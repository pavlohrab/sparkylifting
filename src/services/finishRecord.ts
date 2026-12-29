/**
 * What a finish saves: the workout, the pain in it, and the sets that the person chose to repeat.
 * Nothing here reads or writes the store. The next weight follows from the record by itself.
 */
import { isArea, momentOf, musclesOf, NO_BODY } from "../core/body";
import type { Body, Mark, Moment } from "../core/body";
import type { BodyState } from "../core/bodyState";
import { stateToday } from "../core/dayPlan";
import { withoutGuess } from "../core/guess";
import type { RoutineExercise } from "../core/routineTypes";
import type { LiveExercise, LiveSet } from "../core/running";
import { notAsked } from "../core/painCap";
import { holdAfter } from "../core/targets";
import type { Hold } from "../core/targets";
import type { LoggedSet, TargetSet, TargetView } from "../core/targetTypes";
import type {
  DoneExercise,
  DoneSet,
  FinishAnswers,
  PainSaid,
  WorkoutRecord,
} from "../core/workoutTypes";
import { newUuid } from "../newUuid";
import { withMark } from "./liveBody";
import type { Running, SaidAtFinish } from "./workoutTypes";

export type Finished = {
  record: WorkoutRecord;
  /**
   * The row `hold` of each exercise that was done, where `null` deletes it. Only what the person
   * repeats is in here, because `waiting` finds every other reason in the record.
   */
  holds: Record<string, Hold | null>;
  marks: { opened: Mark[]; closed: Mark[] };
};

/** The strongest first. */
const STATES: BodyState[] = ["injury", "hurt", "back", "sore", "tired"];

const stronger = (a: BodyState, b: BodyState): BodyState =>
  STATES.find((state) => state === a || state === b) ?? null;

/** The key of what hurt and is no exercise. */
export const OTHER = "";

/** The pains chosen at Finish. */
export function chosenHurt(chosen: SaidAtFinish["answer"]["chosen"]) {
  return Object.entries(chosen).flatMap(([key, area]) =>
    area ? [{ key: key === OTHER ? null : key, area }] : [],
  );
}

/** What the row has of the Finish screen. A part that can't be read isn't said. */
export function saidAtFinish({ atFinish }: Partial<Running>): SaidAtFinish {
  const { feel, answer, repeat, minutes } = (atFinish ?? {}) as Partial<SaidAtFinish>;
  const chosen = typeof answer?.chosen === "object" ? Object.entries(answer.chosen ?? {}) : [];
  return {
    feel: feel === "easy" || feel === "ok" || feel === "hard" ? feel : null,
    answer: {
      // Without a place that can be read it is still a pain, also one from an older version
      chosen: Object.fromEntries(chosen.map(([key, area]) => [key, isArea(area) ? area : "other"])),
    },
    repeat: Array.isArray(repeat) ? repeat.filter((key) => typeof key === "string") : [],
    ...(typeof minutes === "number" && minutes >= 1 && { minutes }),
  };
}

/** `body` is the one at Finish, with what was marked during the workout. `now` is the time of it. */
export function finishWorkout(r: Running, a: FinishAnswers, body: Body, now: Moment): Finished {
  const { id, name, startedAt } = r.session;
  const said = Array.isArray(a.hurt) ? a.hurt : [];
  const marks = withMark(
    body.marks,
    said.flatMap(({ area }) => musclesOf(area)),
    "hurt",
    now,
  );
  const bodyAfter = bodyWith(body, marks);

  // A guess that nobody lifted goes first, so that it never counts as a weight that hurt
  const session = r.session.exercises.reduce(
    (s, { key }) => withoutGuess(s, key, r.day.targets[key]),
    r.session,
  );
  const exercises = [...session.exercises, ...goneButHurt(r, a)].flatMap((live) => {
    const pain = painOf(live, r, a);
    const sets = live.sets.filter(({ completedAt }) => completedAt !== null).map(withoutId);
    return sets.length > 0 || pain ? [doneExercise(live, sets, pain, r, bodyAfter, now)] : [];
  });
  const isNamed = (key: string | null) => exercises.some((done) => done.key === key);

  return {
    record: {
      ...{ id, date: momentOf(new Date(startedAt)).day, startedAt, finishedAt: now.at },
      ...{ name, sport: r.sport, routineId: r.routineId, feel: a.feel },
      // A pain in an exercise that nobody knows is still a pain
      pain: said.some(({ key }) => !isNamed(key)),
      exercises: withSkipped(exercises, r),
    },
    holds: holdsOf(exercises, r, a),
    marks,
  };
}

/** Marks an exercise that the routine has more often than the record. */
function withSkipped(done: DoneExercise[], { day }: Running): DoneExercise[] {
  const { routine } = day;
  if (routine.sport !== "lift") return done;
  const times = (list: (string | null | undefined)[], key: string) =>
    list.filter((one) => one === key).length;
  const planned = routine.exercises.map(({ catalogId, ownId }) => catalogId ?? ownId);
  const kept = done.map(({ key }) => key);
  return done.map((one) =>
    times(planned, one.key) > times(kept, one.key) ? { ...one, otherSkipped: true } : one,
  );
}

function bodyWith(body: Body, { opened, closed }: Finished["marks"]): Body {
  const isClosed = (mark: Mark) => closed.some(({ id }) => id === mark.id);
  return {
    ...body,
    marks: [...body.marks.filter((mark) => !isClosed(mark)), ...opened],
    over: [...body.over, ...closed],
  };
}

/** What hurt and is no longer in the workout, because it was swapped or removed. */
function goneButHurt(r: Running, a: FinishAnswers): LiveExercise[] {
  const said = Array.isArray(a.hurt) ? a.hurt : [];
  const keys = new Set([...r.hurt, ...said].map(({ key }) => key));
  return [...keys].flatMap((key) => {
    if (key === null || r.session.exercises.some((live) => live.key === key)) return [];
    const planned = inRoutine(r, key);
    const name = r.hurt.find((hurt) => hurt.key === key)?.name ?? planned?.name;
    if (name === undefined) return [];
    const { timed = false, stepKg = 0 } = planned ?? {};
    return [
      { entryId: newUuid(), key, name, supersetGroup: null, timed, stepKg, last: [], sets: [] },
    ];
  });
}

/**
 * What was said in the middle of the workout. While the sets that hurt are the first ones of `sets`,
 * `after` counts them, so that a corrected weight counts too. When one of them is gone or was ticked
 * again since then, `bar` has them all, because the sets after it say nothing about the pain. One
 * that was ticked again is in it twice, and the easier one counts.
 */
function painSaid(r: Running, key: string, sets: LiveSet[]): PainSaid | null {
  const said = r.hurt.findLast((hurt) => hurt.key === key);
  if (!said) return null;
  const { pain, doneThen } = said;
  if (pain.after === 0 || !doneThen) return pain;
  const then = Object.entries(doneThen);
  const isAsThen = (set: LiveSet | undefined, [id, at]: [string, string | null]) =>
    set?.id === id && set.completedAt === at;
  const done = sets.filter(({ warmup, completedAt }) => !warmup && completedAt !== null);
  if (then.every((one, index) => isAsThen(done[index], one))) return { ...pain, bar: [] };
  const all = r.session.exercises.flatMap((live) => live.sets);
  const bar = then.flatMap((one, index) => {
    const now = all.find(({ id, completedAt }) => id === one[0] && completedAt !== null);
    const isAgain = now && !isAsThen(now, one);
    return [pain.bar[index], isAgain ? toTarget(now) : undefined].filter((set) => !!set);
  });
  return { after: 0, bar };
}

/** The workout as it is now, with everything that was done and everything that hurt. */
export function recordNow(r: Running): WorkoutRecord {
  const nothingSaid: FinishAnswers = { feel: null, hurt: null, repeat: [] };
  return finishWorkout(r, nothingSaid, NO_BODY, momentOf(new Date())).record;
}

/**
 * Only what hurt in a workout that isn't finished, without its sets, or `null`. A pain is in the log
 * as soon as it is said, and the sets are when the workout is finished. `atFinish` is for a workout
 * that is thrown away, with what was chosen on the Finish screen.
 */
export function painRecord(
  r: Running,
  atFinish: ReturnType<typeof chosenHurt> = [],
): WorkoutRecord | null {
  // What was said in the water names no exercise
  const water = (r.pool?.hurt ?? []).map(({ area }) => ({ key: null, area }));
  const said = [...atFinish, ...water];
  if (r.hurt.length === 0 && said.length === 0) return null;
  const nothingElse = { feel: null, hurt: said, repeat: [] };
  const { record } = finishWorkout(r, nothingElse, NO_BODY, momentOf(new Date()));
  const keys = new Set([...r.hurt, ...said].map(({ key }) => key));
  const exercises = [...keys].flatMap((key) => {
    const done = record.exercises.find((one) => one.key === key);
    if (!done?.pain) return [];
    const { after, bar } = done.pain;
    const hurt = done.sets.filter(({ warmup }) => !warmup).slice(0, after);
    const pain: PainSaid = { after: 0, bar: hurt.length > 0 ? hurt.map(toTarget) : bar };
    return [{ ...done, sets: [], pain }];
  });
  return { ...record, exercises };
}

/** What was said in the middle of the workout stands, whatever is said at Finish. */
function painOf({ key, sets }: LiveExercise, r: Running, a: FinishAnswers): PainSaid | null {
  const during = painSaid(r, key, sets);
  if (during) return during;
  if (!Array.isArray(a.hurt) || !a.hurt.some((hurt) => hurt.key === key)) return null;
  const working = sets.filter(({ warmup }) => !warmup);
  const after = working.filter(({ completedAt }) => completedAt !== null).length;
  return { after, bar: after === 0 ? working.map(toTarget) : [] };
}

function doneExercise(
  { entryId, key, name, supersetGroup, sets: all }: LiveExercise,
  sets: DoneSet[],
  pain: PainSaid | null,
  r: Running,
  body: Body,
  now: Moment,
): DoneExercise {
  const e = inRoutine(r, key);
  const target = r.day.targets[key];
  const working = all.filter(({ warmup }) => !warmup).length;
  const inPlan = r.planned[key] ?? e?.sets ?? all.length;
  const gone = r.removed?.[key] ?? 0;
  // A program has its own number of sets, whatever the routine says
  const planned =
    (e?.program && target?.sets.length) || (gone ? Math.max(inPlan, working + gone) : inPlan);
  const removed = planned - (target?.left ?? 0) - working;
  return {
    ...{ entryId, key, name, supersetGroup, pain, sets },
    state: stronger(r.states[key] ?? null, e ? stateToday(e, body, now.day) : null),
    program: !!e?.program,
    planned,
    ...(working > planned - (target?.left ?? 0) && { had: working }),
    // Nothing was asked of a guess. A list all the same, because `null` means made elsewhere
    asked: target ? askedOf(target, target.sets) : null,
    ...(target?.left && { left: target.left }),
    full: target ? askedOf(target, target.full) : null,
    ...(removed > 0 && { removed }),
  };
}

const askedOf = ({ first }: TargetView, sets: TargetSet[]): TargetSet[] =>
  first ? sets.map((set) => ({ ...set, kg: 0 })) : sets;

function holdsOf(exercises: DoneExercise[], r: Running, a: FinishAnswers): Finished["holds"] {
  const holds: Finished["holds"] = {};
  for (const exercise of exercises) {
    const { key, sets, pain, state, program } = exercise;
    const ticked = sets.filter(({ warmup }) => !warmup).map(toTarget);
    // What the lighter workout left out is repeated as it was asked
    const done = [...ticked, ...(ticked.length > 0 ? notAsked(exercise, ticked.at(-1)) : [])];
    // The weight of a program comes from its replay
    if (done.length === 0 || program) continue;
    holds[key] = holdAfter({
      ...{ done, state, pain: pain !== null, repeat: a.repeat.includes(key) },
      planned: r.planned[key] ?? done.length,
      dayItem: r.day.items.find((item) => item.key === key) ?? null,
      from: r.day.targets[key]?.from ?? "rule",
    });
  }
  return holds;
}

/** An exercise that was added or swapped in is in the routine of the running workout too. */
const inRoutine = ({ day }: Running, key: string): RoutineExercise | undefined =>
  day.routine.sport === "lift"
    ? day.routine.exercises.find(({ catalogId, ownId }) => (catalogId ?? ownId) === key)
    : undefined;

const withoutId = ({ id: _, typed: __, kgTyped: ___, ...set }: LiveSet): DoneSet => set;

export const toTarget = ({ kg, reps, seconds }: LoggedSet): TargetSet => ({ kg, reps, seconds });
