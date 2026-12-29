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
import { poolExercise, toPoolSession } from "../core/poolSession";
import type { PoolPart, PoolPartId } from "../core/poolTypes";
import { isPool, type Routine } from "../core/routineTypes";
import { type DonePart, nextPool } from "../core/swim";
import {
  isHeld,
  longestMeters,
  metersOf,
  nextSwim,
  partsSwum,
  speedSwims,
  stepped,
} from "../core/swimNext";
import { cardsOf, type SwimCard } from "../core/swimCards";
import { steadyPace, type SwimPlan, type Swimmer, swimTitle } from "../core/swimNow";
import type { DoneExercise, WorkoutRecord } from "../core/workoutTypes";
import { newUuid } from "../newUuid";
import { finishWorkout } from "./finishRecord";
import type { LocalStore } from "./store/storeTypes";
import type { SwimFinisher } from "./workoutTypes";

const CHANGED = "We changed a part today, so your routine stays as it was.";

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
type Swum = { planned: PoolPart; part: DonePart };
type Entries = ReturnType<typeof toPoolSession>;

/** Also the parts that are open or were skipped. One that is left out today isn't in it. */
function swumParts(plan: SwimPlan, cards: SwimCard[]): Swum[] {
  return cards.flatMap((card, index) => {
    const finished = plan.done[index];
    const row = finished ?? card;
    // An unticked card that today's body closes has no repeats left in its row
    const repeats = row.now?.repeats || card.of;
    if (!row.now || repeats === 0) return [];
    const done = finished?.repeats ?? 0;
    const part = { ...row.now, repeats, done, ok: done >= repeats };
    return [{ planned: row.planned, part }];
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
  const parts = swum.map(({ part }) => part);
  // One for each part with a finished repeat, in the same order
  const entries = within(toPoolSession(parts, sport, endedAt, pace), from, endedAt);
  let next = 0;
  return parts.map((part) => {
    const { sourceId, name } = poolExercise(part.part, sport);
    const sets = part.done > 0 ? entries[next++]!.sets : [];
    const throws = PARTS[part.part].loads.includes("throw");
    return {
      ...{ entryId: newUuid(), key: sourceId, name, supersetGroup: null },
      ...{ pain: null, state: null, program: false, asked: null, full: null },
      planned: part.repeats,
      ...(sets.length === 0 && { dose: doseOfPart({ ...part, intensity: intensityOf(part) }) }),
      ...(throws && { step: (part.step ?? null) as NonNullable<DoneExercise["step"]> | null }),
      sets: sets.map((set) => ({
        ...{ ...set, kg: 0, warmup: false },
        ...{ setType: null, rir: null, rpe: intensityOf(part) / 10 },
      })),
    };
  });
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

/**
 * What comes after a swim that had no routine. A saved routine with a part that an empty swim did
 * wholly takes its one step, with the reason beside it. Else the reason is for the parts as swum,
 * and Add parts offers them.
 */
async function afterEmpty(
  store: LocalStore,
  record: Pick<WorkoutRecord, "exercises" | "feel" | "pain" | "finishedAt" | "eased">,
  state: Swimmer,
  hurt: string | null,
  now: Moment,
  isEmpty: boolean,
) {
  const log = await store.list<WorkoutRecord>("workout");
  const free = record.exercises.filter((e) => {
    const [part] = partsSwum([e]);
    return part && !isHeld(part, state) && !PARTS[part.part].loads.includes("throw");
  });
  const done = partsSwum(free);
  if (isEmpty && !hurt && record.feel !== "hard") {
    for (const routine of (await store.list<Routine>("routine")).filter(isPool)) {
      const here = routine.parts.map((part) => atWall(part, state.poolMeters, state.level));
      const next = stepped(here, done, {
        feel: record.feel,
        level: state.level,
        metersDone: metersOf(record.exercises),
        longestIn30Days: longestMeters(log, now.at),
        ...(routine.goal && { goal: routine.goal }),
        poolMeters: state.poolMeters,
        speedSwims: speedSwims(log, now.at),
      });
      const row = next && (await store.row("routine", routine.id));
      if (!next || !row) continue;
      const parts = routine.parts.map((part, i) =>
        JSON.stringify(next.parts[i]) === JSON.stringify(here[i]) ? part : next.parts[i]!,
      );
      const note = { text: next.why, after: JSON.stringify(parts) };
      const value = { ...routine, parts, note };
      return {
        why: `${next.why} This is for ${routine.name}.`,
        parts: { routineId: routine.id, parts: routine.parts, left: parts },
        next: [{ kind: "routine" as const, id: routine.id, value, ifChange: row.change }],
      };
    }
  }
  const swum = { ...record, exercises: hurt ? record.exercises : free };
  const next = nextSwim(swum, log, state.level, hurt ?? undefined, state.poolMeters);
  return { why: hurt || next.kind !== "same" ? next.why : null };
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
    const times = timesOf(r.session.startedAt, now.at, a.minutes);
    const endedAt = times.finishedAt;
    const from = a.minutes ? times.startedAt : null;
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
    const done = swum.map(({ part }) => part);
    const kcal = poolKcal(done, state.pace, kg);
    const record = {
      ...base.record,
      ...times,
      name,
      sport,
      pain,
      exercises,
      ...eased,
      // 0 says that there is nothing to count, so that the server makes no guess of its own
      kcal: kcal ?? 0,
    } as const;

    const unchanged = { ...base, record, next: [], parts: null, why: null };
    // After a long break the routine stays and nothing is said about it. 19b: the same for a
    // comeback swim.
    if (state.back) return unchanged;
    const started = r.day.routine;
    // "other" is a pain whose place nobody said, so a place that is known comes first
    const place = said.find(({ area }) => area !== "other")?.area ?? water.at(-1)?.area;
    const hurt = pain ? (place ?? "something else") : null;
    // Swum without a routine of its own, such as an empty swim
    if (r.routineId === null && isPool(started)) {
      const empty = started.parts.length === 0;
      return { ...unchanged, ...(await afterEmpty(store, record, state, hurt, now, empty)) };
    }
    const row = r.routineId === null ? null : await store.row("routine", r.routineId);
    const saved = row?.value as Routine | null | undefined;
    if (!row || !isPool(saved) || !isPool(started)) return unchanged;
    // One that was edited during the swim stays as the person left it
    if (JSON.stringify(saved.parts) !== JSON.stringify(started.parts)) return unchanged;
    // What was changed or removed by hand is for today only. An added part is too.
    const own = plan.parts.slice(0, saved.parts.length);
    const isCorrected = saved.parts.some((_, i) => plan.corrected?.[i]);
    const byHand =
      isCorrected || !!plan.removed?.length || JSON.stringify(own) !== JSON.stringify(saved.parts);
    // A pain makes the routine lighter all the same
    if (byHand && !pain) return unchanged;
    const routineCards = cards.slice(0, saved.parts.length);
    if (!pain && isChanged(plan, routineCards, state)) return { ...unchanged, why: CHANGED };

    // One more repeat is one more length of this pool, so a part grows from what was swum here
    const here = saved.parts.map((part) => atWall(part, state.poolMeters, state.level));
    const log = await store.list<WorkoutRecord>("workout");
    const next = nextPool(
      pain ? saved.parts : here,
      swumParts(plan, routineCards).map(({ part }) => part),
      {
        feel: a.feel,
        hurt,
        metersDone: metersOf(exercises),
        longestIn30Days: longestMeters(log, now.at),
        level: state.level,
        ...(saved.goal && { goal: saved.goal }),
        poolMeters: state.poolMeters,
        speedSwims: speedSwims(log, now.at),
      },
    );
    const { why } = next;
    const parts = saved.parts.map((part, i) =>
      JSON.stringify(next.parts[i]) === JSON.stringify(here[i]) ? part : next.parts[i]!,
    );
    // Swum as a routine, what an empty swim added to it needs no reason any more
    const { note, ...plain } = saved;
    if (!note && JSON.stringify(parts) === JSON.stringify(saved.parts)) {
      return { ...unchanged, why };
    }
    return {
      ...unchanged,
      why,
      parts: { routineId: saved.id, parts: saved.parts, left: parts },
      next: [{ kind: "routine", id: saved.id, value: { ...plain, parts }, ifChange: row.change }],
    };
  };
}
