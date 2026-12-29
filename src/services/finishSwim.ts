/**
 * What a finished swim saves besides what a finish of a lift saves too: each part with what was swum
 * of it, its name, and the routine for next time. `liveWorkout.ts` writes it all in one write. The
 * rule for the weight after a pain is only for lifts, so no part has a pain or asked sets.
 */
import type { Moment } from "../core/body";
import { intensityOf, PARTS } from "../core/poolParts";
import { doseOfPart } from "../core/pastSwims";
import { poolKcal } from "../core/poolCalories";
import { atWall, inPlace } from "../core/poolPlace";
import { groups } from "../core/poolRows";
import { poolExercise, toPoolSession } from "../core/poolSession";
import type { PoolPart, PoolPartId } from "../core/poolTypes";
import { isPool, type Routine } from "../core/routineTypes";
import { type DonePart, nextPool } from "../core/swim";
import { cardsOf, type SwimCard } from "../core/swimCards";
import { steadyPace, type SwimPlan, type Swimmer, swimTitle } from "../core/swimNow";
import type { DoneExercise, WorkoutRecord } from "../core/workoutTypes";
import { newUuid } from "../newUuid";
import { finishWorkout } from "./finishRecord";
import type { LocalStore } from "./store/storeTypes";
import type { SwimFinisher } from "./workoutTypes";

const CHANGED = "We changed a part today, so your routine stays as it was.";
const DAYS_OF_LONGEST = 30;

/** A medley that was swum without a stroke doesn't keep a name that promises a medley. */
const SAVED_AS: Partial<Record<PoolPartId, string>> = {
  mednofly: "Medley, without butterfly",
  medfree: "Medley, without butterfly and backstroke",
  mednobr: "Medley, without breaststroke",
  mednoleg: "Medley, without butterfly and breaststroke",
  kick: "Medley, only the legs",
  flykick: "Medley, only the legs",
  backkick: "Medley, only the legs",
};
const MEDLEYS: PoolPartId[] = ["medley", "medley2", "strokes"];

/** A part as it was swum, or was to be swum: `repeats` of it, and `done` of those. */
type Swum = { planned: PoolPart; part: DonePart; rows: DonePart[]; time?: number };
type Entries = ReturnType<typeof toPoolSession>;

/** Also the parts that are open or were skipped. One that is left out today isn't in it. */
function swumParts(plan: SwimPlan, cards: SwimCard[]): Swum[] {
  return cards.flatMap((card, index) => {
    const finished = plan.done[index];
    const row = finished ?? card;
    // An unticked card that today's body closes has no repeats left in its row
    const repeats = row.now?.repeats || card.of;
    if (!row.now || repeats === 0) return [];
    const time = card.time && { time: card.time };
    if (plan.sets?.[index] && card.rows.length) {
      const rows = groups(card.rows);
      const done = card.rows.filter((each) => each.done).length;
      const first = card.rows.find((each) => each.done) ?? card.rows[0]!;
      const all = card.rows.length;
      const part = { ...first.part, repeats: all, done, ok: done >= all };
      return [{ planned: row.planned, part, rows, ...time }];
    }
    const done = finished?.repeats ?? 0;
    const part = { ...row.now, repeats, done, ok: done >= repeats };
    return [{ planned: row.planned, part, rows: [part], ...time }];
  });
}

/** Whether today made another swim of it than the routine has in this pool. */
function isChanged(plan: SwimPlan, cards: SwimCard[], { poolMeters, level }: Swimmer): boolean {
  return cards.some((card, index) => {
    const { planned, now } = plan.done[index] ?? card;
    if (!now) return true;
    const usual = inPlace(planned, plan.place, poolMeters, level);
    return (["part", "repeats", "meters", "seconds", "reps"] as const).some(
      (key) => now[key] !== usual[key],
    );
  });
}

/** `from`: no set begins before it. */
function doneExercises(
  swum: Swum[],
  sport: "swim" | "polo",
  endedAt: string,
  pace: number,
  from: string | null,
): DoneExercise[] {
  // One for each group of rows with a finished repeat, in the same order
  const all = swum.flatMap(({ rows }) => rows);
  const entries = within(toPoolSession(all, sport, endedAt, pace), from, endedAt);
  let next = 0;
  return swum.map(({ part, rows, time }) => {
    const { sourceId, name } = poolExercise(part.part, sport);
    const sets = rows
      .filter((row) => row.done > 0)
      .flatMap((row) =>
        entries[next++]!.sets.map((set) => ({ ...set, rpe: intensityOf(row) / 10 })),
      );
    const throws = PARTS[part.part].loads.includes("throw");
    return {
      ...{ entryId: newUuid(), key: sourceId, name, supersetGroup: null },
      ...{ pain: null, state: null, program: false, asked: null, full: null },
      planned: part.repeats,
      ...(time && sets.length > 0 && { seconds: time }),
      ...(sets.length === 0 && { dose: doseOfPart({ ...part, intensity: intensityOf(part) }) }),
      ...(throws && { step: (part.step ?? null) as NonNullable<DoneExercise["step"]> | null }),
      sets: sets.map((set) => ({
        ...{ ...set, kg: 0, warmup: false },
        ...{ setType: null, rir: null },
      })),
    };
  });
}

/** The minutes of the parts together, when they are more than the clock. */
export function partMinutes(
  cards: { ticked: number; time?: number }[],
  startedAt: string,
  now: string,
): number | undefined {
  const seconds = cards.reduce((sum, c) => sum + (c.ticked > 0 ? (c.time ?? 0) : 0), 0);
  const clock = (Date.parse(now) - Date.parse(startedAt)) / 1000;
  return seconds > clock ? Math.min(600, Math.ceil(seconds / 60)) : undefined;
}

/**
 * The times of the sets are worked out from the pace, which can be slower than the person swam. With
 * a time that was said, they all get shorter alike to fit in it.
 */
function within(entries: Entries, from: string | null, endedAt: string): Entries {
  const [start, end] = [Date.parse(from ?? ""), Date.parse(endedAt)];
  const first = Date.parse(entries[0]?.sets[0]?.startedAt ?? "");
  if (!(first < start)) return entries;
  const fit = (at: string) =>
    new Date(end - Math.round(((end - Date.parse(at)) * (end - start)) / (end - first)));
  return entries.map((entry) => ({
    ...entry,
    sets: entry.sets.map((set) => ({
      ...set,
      startedAt: fit(set.startedAt).toISOString(),
      completedAt: fit(set.completedAt).toISOString(),
    })),
  }));
}

const metersOf = (exercises: DoneExercise[]) =>
  exercises.flatMap((e) => e.sets).reduce((sum, set) => sum + (set.meters ?? 0), 0);

/** In the 30 days before this day. */
async function longestSwim(store: LocalStore, now: Moment): Promise<number> {
  const first = Date.parse(now.at) - DAYS_OF_LONGEST * 86_400_000;
  const all = await store.list<WorkoutRecord>("workout");
  const swims = all.filter((w) => w.sport !== "lift" && Date.parse(w.finishedAt) >= first);
  return Math.max(0, ...swims.map((w) => metersOf(w.exercises)));
}

/**
 * The start and the finish, when the person said how long it took. The phone lay in the bag, so the
 * clock can have run on after the swim, or have started late. It never ends later than now. The day
 * of the record stays the day of Start.
 */
export function timesOf(
  startedAt: string,
  now: string,
  minutes: number | undefined,
): Pick<WorkoutRecord, "startedAt" | "finishedAt" | "savedAt"> {
  if (!minutes) return { startedAt, finishedAt: now };
  const [start, end, took] = [Date.parse(startedAt), Date.parse(now), minutes * 60_000];
  if (start + took >= end) {
    return { startedAt: new Date(end - took).toISOString(), finishedAt: now };
  }
  return { startedAt, finishedAt: new Date(start + took).toISOString(), savedAt: now };
}

export function swimFinisher(
  store: LocalStore,
  swimmer: (today: string) => Promise<Swimmer>,
  noBallOn: () => Promise<string | null>,
): SwimFinisher {
  return async (r, a, body, now) => {
    const plan = r.pool!;
    const state = { ...(await swimmer(now.day)), body };
    const cards = cardsOf({ ...plan, noBall: (await noBallOn()) === now.day }, state);
    const base = finishWorkout(r, a, body, now);
    const swum = swumParts(plan, cards);
    // One water polo part makes it water polo
    const isPolo = swum.some(({ planned, part }) =>
      [planned, part].some((each) => PARTS[each.part].sport === "polo"),
    );
    const sport = isPolo ? "polo" : "swim";
    const minutes = a.minutes ?? partMinutes(cards, r.session.startedAt, now.at);
    const times = timesOf(r.session.startedAt, now.at, minutes);
    const endedAt = times.finishedAt;
    const from = minutes ? times.startedAt : null;
    const exercises = doneExercises(swum, sport, endedAt, steadyPace(state.pace), from);

    const said = Array.isArray(a.hurt) ? a.hurt : [];
    // Marked on the body while the swim was going on, whatever is said at Finish
    const inWater = body.marks.some(
      ({ kind, to, from }) =>
        kind === "hurt" && to === null && Date.parse(from.at) >= Date.parse(r.session.startedAt),
    );
    const water = plan.hurt ?? [];
    const pain = said.length > 0 || water.length > 0 || inWater;

    const medley = swum.find(
      ({ planned, part }) => part.done > 0 && MEDLEYS.includes(planned.part) && SAVED_AS[part.part],
    );
    const name =
      medley && /medley/i.test(r.session.name)
        ? SAVED_AS[medley.part.part]!
        : swimTitle(cards, r.session.name, state).title;
    // Shorter than the routine on the way back, so the way goes on from it
    const eased = state.back && isChanged(plan, cards, state) ? { eased: true as const } : {};
    const kg = await store.get<number>("setting", "body-weight");
    const done = swum.flatMap(({ rows }) => rows);
    const kcal = poolKcal(done, state.pace, kg);
    const record = {
      ...base.record,
      ...times,
      name,
      sport,
      pain,
      exercises,
      ...eased,
      poolMeters: state.poolMeters,
      // 0 says that there is nothing to count, so that the server makes no guess of its own
      kcal: kcal ?? 0,
    } as const;

    const unchanged = { ...base, record, next: [], parts: null, why: null };
    // After a long break the routine stays and nothing is said about it. 19b: the same for a
    // comeback swim.
    if (state.back) return unchanged;
    const row = r.routineId === null ? null : await store.row("routine", r.routineId);
    const saved = row?.value as Routine | null | undefined;
    const started = r.day.routine;
    if (!row || !isPool(saved) || !isPool(started)) return unchanged;
    // One that was edited during the swim stays as the person left it
    if (JSON.stringify(saved.parts) !== JSON.stringify(started.parts)) return unchanged;
    // What was changed or removed by hand is for today only. An added part is too.
    const own = plan.parts.slice(0, saved.parts.length);
    const isCorrected = saved.parts.some((_, i) => plan.corrected?.[i] || plan.sets?.[i]?.byHand);
    const byHand =
      isCorrected || !!plan.removed?.length || JSON.stringify(own) !== JSON.stringify(saved.parts);
    // A pain makes the routine lighter all the same
    if (byHand && !pain) return unchanged;
    const routineCards = cards.slice(0, saved.parts.length);
    if (!pain && isChanged(plan, routineCards, state)) return { ...unchanged, why: CHANGED };

    // One more repeat is one more length of this pool, so a part grows from what was swum here
    const here = saved.parts.map((part) => atWall(part, state.poolMeters, state.level));
    const next = nextPool(
      pain ? saved.parts : here,
      swumParts(plan, routineCards).map(({ part }) => part),
      {
        feel: a.feel,
        // "other" is a pain whose place nobody said, so a place that is known comes first
        hurt: pain
          ? (said.find(({ area }) => area !== "other")?.area ??
            water.at(-1)?.area ??
            "something else")
          : null,
        metersDone: metersOf(exercises),
        longestIn30Days: await longestSwim(store, now),
        level: state.level,
      },
    );
    const { why } = next;
    const parts = saved.parts.map((part, i) =>
      JSON.stringify(next.parts[i]) === JSON.stringify(here[i]) ? part : next.parts[i]!,
    );
    if (JSON.stringify(parts) === JSON.stringify(saved.parts)) return { ...unchanged, why };
    return {
      ...unchanged,
      why,
      parts: { routineId: saved.id, parts: saved.parts, left: parts },
      next: [{ kind: "routine", id: saved.id, value: { ...saved, parts }, ifChange: row.change }],
    };
  };
}
