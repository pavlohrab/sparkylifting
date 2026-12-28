/**
 * An edit replaces the plan on the server. One that this app didn't make has things there that the
 * phone never got, such as its name, its end and sessions of one exercise. They go back.
 */
import type { Plan } from "../core/week";
import { presetSetFields } from "./serverTypes";
import type { SaveWorkoutPlanPayload, WorkoutPlanTemplate } from "./serverTypes";

export const OUR_NAME = "SparkyLifting";
/** In a description. `in order` is said of a week that the phone has in order. */
const DAYS = /SparkyLifting, ([1-7]) days? a week(, in order)?/;
const OURS = /^SparkyLifting, [1-7] days? a week$/;

type There = NonNullable<WorkoutPlanTemplate["assignments"]>[number];
type Sent = SaveWorkoutPlanPayload["assignments"][number];

/**
 * The plan as the phone last saw it. `phoneLacks` are assignments that we sent back without having
 * them, and `sending` are the presets of a save whose answer we may never get.
 */
export type Known = WorkoutPlanTemplate & { phoneLacks?: number[]; sending?: string[] };

export const isOurs = (p: WorkoutPlanTemplate) =>
  p.plan_name === OUR_NAME && OURS.test(p.description ?? "");

export const daysDescribed = (description: string, weekInOrder: boolean): number | undefined => {
  const found = DAYS.exec(description);
  // A week with a routine twice says nothing about days, unless the phone wrote it
  return found && (!weekInOrder || found[2]) ? Number(found[1]) : undefined;
};

/** In the order of the sessions, and for days of a week from Monday. */
export const inOrder = (assignments: There[]) =>
  [...assignments].sort(
    (a, b) =>
      (a.session_index ?? 0) - (b.session_index ?? 0) ||
      (((a.day_of_week ?? 0) + 6) % 7) - (((b.day_of_week ?? 0) + 6) % 7) ||
      (a.sort_order ?? 0) - (b.sort_order ?? 0),
  );

/** A routine on two days, which the phone can only have in order. */
const onTwoDays = (assignments: There[]) =>
  assignments.some((a) =>
    assignments.some(
      (b) => a.workout_preset_id === b.workout_preset_id && a.day_of_week !== b.day_of_week,
    ),
  );

/** An assignment as a request takes it. It keeps its id. */
export const asRequest = (a: There): Sent => ({
  id: a.id,
  day_of_week: a.day_of_week,
  session_index: a.session_index ?? null,
  session_name: a.session_name ?? null,
  sort_order: a.sort_order ?? 0,
  ...(a.workout_preset_id != null && { workout_preset_id: a.workout_preset_id }),
  ...(a.exercise_id != null && { exercise_id: a.exercise_id }),
  // The request takes no other fields, such as the id of a set
  sets: a.sets.map(
    (set) =>
      Object.fromEntries(
        Object.entries(set).filter(([key]) => Object.hasOwn(presetSetFields, key)),
      ) as Sent["sets"][number],
  ),
});

/**
 * What the phone has of the assignments. `routineOf` gives the routine of a preset that has a link.
 * A routine of the order that isn't sent counts as one that we don't have.
 */
function carriedBy(
  known: Known,
  plan: Plan,
  body: SaveWorkoutPlanPayload,
  routineOf: Map<string, string>,
) {
  const ids = new Set(known.assignments?.map((a) => a.id));
  const sent = new Set(body.assignments.map((a) => String(a.workout_preset_id)));
  return (a: There) => {
    const preset = String(a.workout_preset_id);
    const routine = routineOf.get(preset);
    if (routine === undefined || (plan.order.includes(routine) && !sent.has(preset))) return false;
    if (known.phoneLacks?.includes(a.id)) return false;
    return ids.has(a.id) || !!known.sending?.includes(preset);
  };
}

/** Ours in the order of the phone, and between them what the phone never got, after its neighbor. */
function merged(
  body: SaveWorkoutPlanPayload,
  there: There[],
  carried: (a: There) => boolean,
): { assignments: Sent[]; lacks: number[] } {
  const free = [...there];
  const isWeekly = body.schedule_type === "weekly";
  const matched = body.assignments.map((mine) => {
    const same = free.filter((a) => String(a.workout_preset_id) === String(mine.workout_preset_id));
    const theirs =
      same.find((a) => carried(a) && a.day_of_week === mine.day_of_week) ??
      same.find(carried) ??
      same[0];
    if (!theirs) return { from: undefined, sent: mine };
    free.splice(free.indexOf(theirs), 1);
    return {
      from: theirs,
      sent: { ...asRequest(theirs), day_of_week: mine.day_of_week },
    };
  });
  const all: { from: There | undefined; sent: Sent }[] = [...matched];
  const lacking = free.filter((a) => !carried(a));
  for (const a of lacking) {
    const before = there.slice(0, there.indexOf(a)).reverse();
    const at = before.map((b) => all.findIndex((one) => one.from === b)).find((i) => i >= 0) ?? -1;
    all.splice(at + 1, 0, { from: a, sent: asRequest(a) });
  }

  let session = 0;
  const assignments = all.map(({ from, sent }, i): Sent => {
    // Two that were one session stay one while they are next to each other
    const last = all[i - 1]?.from?.session_index;
    if (i === 0 || from?.session_index == null || from.session_index !== last) session++;
    // A week takes no session without a day, so it gets the one next to it
    const day = isWeekly
      ? (sent.day_of_week ??
        all.slice(0, i).findLast((one) => one.sent.day_of_week !== null)?.sent.day_of_week ??
        all.find((one) => one.sent.day_of_week !== null)!.sent.day_of_week)
      : null;
    return { ...sent, day_of_week: day, session_index: isWeekly ? null : session, sort_order: i };
  });
  return { assignments, lacks: lacking.map((a) => a.id) };
}

/** Their description with our days, only when a pull would read another number from it. */
function describe(description: string, days: number, weekInOrder: boolean, sessions: number) {
  if ((daysDescribed(description, weekInOrder) ?? Math.min(sessions, 7)) === days) {
    return description;
  }
  const text = `${OUR_NAME}, ${days} ${days === 1 ? "day" : "days"} a week`;
  const mine = weekInOrder ? `${text}, in order` : text;
  if (DAYS.test(description)) return description.replace(DAYS, mine);
  return description ? `${description}\n${mine}` : mine;
}

/**
 * The body to send for a plan from the web: `body` is ours, `there` the plan as it is now. What the
 * person changed on the phone wins. `lacks` are the sessions that went back.
 */
export function keepTheirs(
  body: SaveWorkoutPlanPayload,
  plan: Plan,
  there: WorkoutPlanTemplate,
  known: Known,
  routineOf: Map<string, string>,
): { body: SaveWorkoutPlanPayload; lacks: number[] } {
  const stored = inOrder(there.assignments ?? []);
  const carried = carriedBy(known, plan, body, routineOf);
  const had = inOrder(known.assignments ?? []).filter(carried);
  const presetsOf = (list: { workout_preset_id?: string | number | null | undefined }[]) =>
    list.map((a) => String(a.workout_preset_id)).join();
  // The phone has a routine on two days in order. While that order stays, the days stay too.
  const keepsWeek =
    plan.mode === "in-order" &&
    there.schedule_type === "weekly" &&
    known.schedule_type === "weekly" &&
    onTwoDays(had) &&
    presetsOf(had) === presetsOf(body.assignments);
  const { assignments, lacks } = keepsWeek
    ? {
        assignments: stored.map(asRequest),
        lacks: stored.filter((a) => !carried(a)).map((a) => a.id),
      }
    : merged(body, stored, carried);
  const end = there.end_date?.slice(0, 10) ?? null;
  const description = there.description ?? "";
  return {
    lacks,
    body: {
      ...body,
      plan_name: there.plan_name,
      description:
        // Days don't count on fixed days
        plan.mode === "fixed"
          ? description
          : describe(description, plan.daysPerWeek, keepsWeek, body.assignments.length),
      // The server takes no end before the start
      end_date: end !== null && end < body.start_date ? null : end,
      schedule_type: keepsWeek ? "weekly" : body.schedule_type,
      entry_mode: there.entry_mode ?? "prompt",
      assignments,
    },
  };
}
