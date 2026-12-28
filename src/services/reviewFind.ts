/**
 * What the review once a week has to say. It comes on Monday and looks at the workouts up to
 * Sunday. What the workouts of today no longer show is left out. Writes nothing.
 */
import { byId } from "../catalog/types";
import { dayBefore } from "../core/body";
import type { Body } from "../core/body";
import { keyOf, leftOut } from "../core/dayPlan";
import { findOne, isRecent, wentDown } from "../core/review";
import type { Down, Found, Said } from "../core/review";
import { offerFor } from "../core/reviewOffer";
import type { Offer } from "../core/reviewOffer";
import { routineExercise } from "../core/routineTypes";
import type { Routine, RoutineExercise } from "../core/routineTypes";
import { oneSetLess } from "../core/shorten";
import { fromNext, nextRoutine, plannedWeek } from "../core/week";
import type { Plan } from "../core/week";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { BodyServices } from "./bodyTypes";
import { painRecord } from "./finishRecord";
import type { PlanServices } from "./planTypes";
import type { ReminderServices } from "./remindersTypes";
import type { Lighter, ReviewItem, WeekReview } from "./reviewTypes";
import type { RoutineServices } from "./routinesTypes";
import type { LocalStore } from "./store/storeTypes";
import { hasTargets, isWorkout } from "./workoutRow";
import type { WorkoutServices } from "./workoutTypes";

export type Sources = {
  body: Pick<BodyServices, "read" | "forTargets">;
  plan: Pick<PlanServices, "read" | "done" | "choice">;
  reminders: Pick<ReminderServices, "due" | "read">;
  routines: Pick<RoutineServices, "list" | "drafts" | "save" | "keepDraft">;
  workout: Pick<WorkoutServices, "prepare" | "running">;
};

/**
 * `closed` is the Monday of the week that got Done. `said` has the day of the last answer by key.
 * `swapped` has what a swap brought in. The start of a workout reads `lighter`.
 */
export type Saved = {
  closed: string | null;
  said: Said;
  lighter: { routineId: string; at: string } | null;
  swapped: string[];
};

export const ROW = { kind: "setting", id: "review" } as const;
export const LIGHTER = "lighter";
const MOST_ITEMS = 3;

export const mondayOf = (day: string): string =>
  dayBefore(day, (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7);

export const exercisesOf = (routine: Routine): RoutineExercise[] =>
  routine.sport === "lift" ? routine.exercises : [];

const setsIn = (exercises: RoutineExercise[]) => exercises.reduce((sum, { sets }) => sum + sets, 0);

/** The routine with one set less, without what the body leaves out. `null` when none can go. */
export function lighterOf(routine: Routine, body: Body): Lighter | null {
  const exercises = exercisesOf(routine).filter((e) => !leftOut(e, body));
  const of = setsIn(exercises);
  const sets = setsIn(oneSetLess(exercises));
  return sets < of ? { routineId: routine.id, name: routine.name, sets, of } : null;
}

/** The routines of the plan first, in their order. */
function planFirst(routines: Routine[], plan: Plan | null): Routine[] {
  const place = (routine: Routine) => {
    const at = plan?.order.indexOf(routine.id) ?? -1;
    return at < 0 ? Infinity : at;
  };
  // Two outside the plan stay as they are
  return [...routines].sort((a, b) => place(a) - place(b) || 0);
}

export async function saved(store: LocalStore): Promise<Saved> {
  const row = await store.get<Partial<Saved>>(ROW.kind, ROW.id);
  return { closed: null, said: {}, lighter: null, swapped: [], ...row };
}

/** The finished workouts, and what hurt in the ones that weren't finished. */
export async function workouts(
  { body, workout }: Sources,
  store: LocalStore,
): Promise<WorkoutRecord[]> {
  const rows = await Promise.all([store.list<unknown>("workout"), store.list("lost-pain")]);
  const running = workout.running();
  const hurtNow = running && painRecord(running);
  const read = [...rows.flat(), ...(hurtNow ? [hurtNow] : [])].filter(
    (value): value is WorkoutRecord => isWorkout(value) && hasTargets(value),
  );
  return body.forTargets(read);
}

/**
 * The keys of what `prepare` leaves out or makes lighter today, and of what hurt the last time. A
 * muscle that is only tired or sore gives a `hold`, which doesn't count, or a person who trains on
 * Sunday would never hear about it on Monday.
 */
export async function held(
  { workout }: Sources,
  routine: Routine,
  day: string,
): Promise<Set<string>> {
  const { changes, targets } = await workout.prepare(routine, day, []);
  const hurt = Object.keys(targets).filter((key) => targets[key]!.pains > 0);
  return new Set([...changes.filter(({ kind }) => kind !== "hold").map(({ key }) => key), ...hurt]);
}

/** Whether what the offer brings in is as planned today. */
export async function mayBring(
  from: Sources,
  routine: Routine,
  offer: Offer,
  day: string,
): Promise<boolean> {
  if (offer.kind !== "swap" && offer.kind !== "harder") return true;
  const next = byId(offer.to);
  if (!next) return false;
  const alone = { ...routine, sport: "lift" as const, exercises: [routineExercise(next)] };
  return (await held(from, alone, day)).size === 0;
}

async function changesFor(
  from: Sources,
  all: WorkoutRecord[],
  ordered: Routine[],
  thePlan: Plan | null,
  state: Saved,
  day: string,
): Promise<ReviewItem[]> {
  const monday = mondayOf(day);
  const until = dayBefore(monday, 1);
  // What was taken this week counts, so no fourth one comes after it
  const answered = Object.entries(state.said).filter(
    ([key, date]) => key !== LIGHTER && date >= monday,
  );
  const room = MOST_ITEMS - answered.length;
  const items: ReviewItem[] = [];
  if (room <= 0) return items;

  const { body, reminders, routines } = from;
  const [drafts, due, { goal }] = await Promise.all([
    routines.drafts(),
    reminders.due(day),
    reminders.read(),
  ]);
  const bodyNow = await body.read(day);
  const isDue = new Set(due.map(({ muscle }) => muscle));
  const week = thePlan ? plannedWeek(thePlan, ordered) : null;
  const used = new Set(state.swapped);

  for (const routine of ordered) {
    if (items.length >= room) return items;
    if (drafts.some(({ id }) => id === routine.id)) continue;
    // `prepare` reads the whole history, so it is only asked about what has a finding
    const findings = exercisesOf(routine).flatMap((e) => {
      if (e.muscles?.main.some((muscle) => isDue.has(muscle))) return [];
      const bySunday = findOne(all, e, routine.id, state.said, until, day);
      const byToday = bySunday && findOne(all, e, routine.id, state.said, day, day);
      return bySunday && byToday?.kind === bySunday.kind
        ? [{ e, key: keyOf(e), bySunday, byToday }]
        : [];
    });
    let heldNow: Set<string> | null = null;
    for (const { e, key, bySunday, byToday } of findings) {
      if (items.length >= room) return items;
      if (items.some((item) => item.key === key)) continue;
      if (!heldNow) {
        // Each entry of such a key, also a second one without a finding
        const found = new Set(findings.map((each) => each.key));
        const asked = exercisesOf(routine).filter((each) => found.has(keyOf(each)));
        heldNow = await held(from, { ...routine, sport: "lift", exercises: asked }, day);
      }
      if (heldNow.has(key)) continue;

      const found: Found =
        bySunday.kind === "still" && byToday.kind === "still"
          ? { ...bySunday, hard: bySunday.hard || byToday.hard }
          : bySunday;
      // A routine of its own for what counts as used
      const before: Routine = {
        ...{ id: "", name: "", folder: null, sport: "lift" },
        exercises: [...used].flatMap((id) => {
          const exercise = byId(id);
          return exercise ? [routineExercise(exercise)] : [];
        }),
      };
      const underGoal = () =>
        week !== null && !!e.muscles?.main.some((muscle) => (week[muscle] ?? 0) < goal);
      const offer = offerFor(found, [...ordered, before], bodyNow, day, underGoal);
      if (!offer || !(await mayBring(from, routine, offer, day))) continue;
      if (offer.kind === "swap") used.add(offer.to);
      items.push({ ...found, name: e.name, routineName: routine.name, now: e, offer });
    }
  }
  return items;
}

/** One lighter workout for lifts that went down, or `null`. */
async function lighterFor(
  { body, plan }: Sources,
  all: WorkoutRecord[],
  ordered: Routine[],
  thePlan: Plan,
  state: Saved,
  day: string,
): Promise<{ down: Down; lighter: Lighter } | null> {
  const until = dayBefore(mondayOf(day), 1);
  const down = wentDown(all, ordered, state.said, until, day);
  if (!down || !wentDown(all, ordered, state.said, day, day)) return null;

  const [history, choice, bodyNow] = await Promise.all([
    plan.done(thePlan.start),
    plan.choice(day),
    body.read(day),
  ]);
  const chosen = choice && thePlan.order.includes(choice.routineId) ? choice : null;
  const next = nextRoutine(thePlan, history, day, chosen, ordered);
  if (!next) return null;
  for (const id of fromNext(thePlan, next.routineId)) {
    const routine = ordered.find((each) => each.id === id);
    if (!routine) continue;
    const hasOne = exercisesOf(routine).some(
      (e) => !leftOut(e, bodyNow) && down.lifts.some(({ key }) => key === keyOf(e)),
    );
    const lighter = hasOne ? lighterOf(routine, bodyNow) : null;
    if (lighter) return { down, lighter };
  }
  return null;
}

export async function reviewOf(
  from: Sources,
  store: LocalStore,
  day: string,
): Promise<WeekReview | null> {
  const { plan, routines } = from;
  const state = await saved(store);
  const monday = mondayOf(day);
  const isLighterMade = (state.said[LIGHTER] ?? "") >= monday;
  if (state.closed === monday || isLighterMade) return null;

  const [all, list, thePlan] = await Promise.all([
    workouts(from, store),
    routines.list(),
    plan.read(),
  ]);
  // A file from Hevy alone says too little to bring the row on Train
  const isLoggedHere = all.some((w) => w.sport === "lift" && !w.from && isRecent(w, day));
  if (!isLoggedHere) return null;
  const ordered = planFirst(list, thePlan);
  const less = thePlan && (await lighterFor(from, all, ordered, thePlan, state, day));
  if (less) return { kind: "lighter", down: less.down, ...less.lighter };
  const items = await changesFor(from, all, ordered, thePlan, state, day);
  return items.length > 0 ? { kind: "changes", items } : null;
}
