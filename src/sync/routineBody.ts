/**
 * A routine of ours as a preset of SparkyFitness, and back. An edit changes only what differs from
 * the preset, because the server deletes everything that we don't send again.
 */
import { byId } from "../catalog/types";
import { isWarmupOrDropSetType } from "../core/history";
import { type ProgramStart, startState } from "../core/programs";
import {
  type ProgramLift,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../core/routineTypes";
import { presetExerciseExtras, presetSetFields } from "./serverTypes";
import type { WorkoutPreset, WorkoutPresetCreatePayload } from "./serverTypes";

/** `starts` is by the id of the exercise, only for GZCLP and 5/3/1 lifts. */
export type RoutineWithStarts = { routine: Routine; starts: Record<string, ProgramStart> };

type PresetExercise = WorkoutPreset["exercises"][number];
type SentExercise = NonNullable<WorkoutPresetCreatePayload["exercises"]>[number];
type SentSet = NonNullable<SentExercise["sets"]>[number];
type Range = Pick<RoutineExercise, "timed" | "repsMin" | "repsMax">;
type Mode = PresetExercise["progression_mode"];

/** What a double progression without numbers counts from and to. */
const DEFAULT_RANGE = { min: 8, max: 12 };
/** What the server stores for an exercise that was sent without an increment. */
const SERVER_STEP_KG = 5;

const keyOf = ({ catalogId, ownId, name }: RoutineExercise): string => {
  const key = catalogId ?? ownId;
  if (key === null) throw new Error(`${name} has no id`);
  return key;
};

const isNormal = ({ set_type }: { set_type?: string | null }) => !isWarmupOrDropSetType(set_type);

/** SparkyFitness reads a missing number as 0. */
export const positive = (value: number | null | undefined): number | null =>
  value != null && value > 0 ? value : null;

/** In these modes `rep_goal` counts the reps of all sets together, 24 for 3 sets of 8. The server
 * stores a missing mode as `rep_goal`. */
const isTotal = (mode: Mode) => mode == null || mode === "rep_goal" || mode === "step_load";

/** The increment is a number of reps. `step_load` reads it like that with any type, and double
 * progression never does. */
const countsReps = (mode: Mode, type: PresetExercise["increment_type"]) =>
  mode === "step_load" || (type === "reps" && mode !== "double_progression");

/** Only the fields of a request. An answer has more, and the ones that are missing stay missing. */
export function pick<K extends string, T extends { [key in K]?: unknown }>(
  fields: Record<K, unknown>,
  from: T,
): Pick<T, K> {
  const keys = (Object.keys(fields) as K[]).filter((key) => from[key] !== undefined);
  return Object.fromEntries(keys.map((key) => [key, from[key]])) as Pick<T, K>;
}

// Our mark

const MARK = /^SparkyLifting (\S+)$/;
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

const markIn = (line: string): string | null => MARK.exec(line.trim())?.[1] ?? null;

/** The id of our routine, from the line that we put into the description of its preset. */
export function routineIdIn(description: string | null): string | null {
  const ids = (description ?? "").split("\n").map(markIn);
  return ids.filter((id) => id !== null).at(-1) ?? null;
}

export function withMark(description: string | null, id: string): string {
  const mark = `SparkyLifting ${id}`;
  if (!description) return mark;
  // Another line that starts with our name can be a sentence of a person
  const isOurs = (line: string) => {
    const found = markIn(line);
    return found !== null && (found === id || UUID.test(found));
  };
  const others = description.split("\n").filter((line) => !isOurs(line));
  return [...others, mark].join("\n");
}

// The sentence about GZCLP and 5/3/1

const PROGRAMS: { name: string; program: ProgramLift }[] = [
  { name: "GZCLP heavy lift", program: { kind: "t1" } },
  { name: "GZCLP medium lift", program: { kind: "t2" } },
  { name: "GZCLP small lift", program: { kind: "t3" } },
  { name: "5/3/1 with First Set Last", program: { kind: "w531", back: "fsl" } },
  { name: "5/3/1 with Boring But Big", program: { kind: "w531", back: "bbb" } },
];
const NAMES = PROGRAMS.map(({ name }) => name).join("|");
/** A name alone counts only at the end, because a person can write about a program too. */
const SENTENCE = new RegExp(
  `(?:^| |(?<=\\s))(${NAMES})(?:, starts at (\\d+(?:\\.\\d+)?) kg since (\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z)|\\s*$)`,
);

type Sentence = { name: string; program: ProgramLift; start: ProgramStart | null };

function sentenceIn(notes: string | null | undefined): Sentence | null {
  const [, name, kg, from] = SENTENCE.exec(notes ?? "") ?? [];
  const known = PROGRAMS.find((one) => one.name === name);
  if (!known) return null;
  const program = { ...known.program };
  const start =
    kg !== undefined && from !== undefined
      ? { start: { ...startState(program, 100), kg: Number(kg) }, from }
      : null;
  return { name: known.name, program, start };
}

const withoutSentence = (notes: string | null | undefined): string | null =>
  notes?.replace(SENTENCE, "") || null;

/** 5/3/1 without a word about its lighter sets does First Set Last. */
function nameOf({ kind, back = "fsl" }: ProgramLift): string {
  const found = PROGRAMS.find(
    ({ program }) => program.kind === kind && (kind !== "w531" || program.back === back),
  );
  if (!found) throw new Error(`No name for ${kind}`);
  return found.name;
}

function notesFor(
  notes: string | null | undefined,
  program: ProgramLift | null,
  start: ProgramStart | undefined,
): string | null | undefined {
  const old = sentenceIn(notes);
  if (!program) return old ? withoutSentence(notes) : notes;
  const name = nameOf(program);
  if (old?.name === name) {
    const isSame = old.start?.start.kg === start?.start.kg && old.start?.from === start?.from;
    // A start that we don't know stays
    if (!start || isSame) return notes;
  }
  const sentence = start ? `${name}, starts at ${start.start.kg} kg since ${start.from}` : name;
  return [withoutSentence(notes), sentence].filter((text) => text !== null).join(" ");
}

// The range

/** What the preset says, or null when it says nothing. */
function rangeIn(e: PresetExercise): Range | null {
  const first = e.sets.find(isNormal);
  const reps = positive(first?.reps);
  const seconds = positive(first?.duration);
  const goal = positive(e.rep_goal);
  if (seconds !== null && reps === null) {
    return { timed: true, repsMin: seconds, repsMax: Math.max(seconds, goal ?? 0) };
  }
  if (e.progression_mode === "double_progression") {
    const repsMax = goal ?? DEFAULT_RANGE.max;
    const least = positive(e.rep_range_min) ?? DEFAULT_RANGE.min;
    return { timed: false, repsMin: Math.max(1, Math.min(least, repsMax - 1)), repsMax };
  }
  const isProgram = sentenceIn(first?.notes) !== null;
  if (!isProgram && (isTotal(e.progression_mode) || e.progression_mode === "manual")) {
    const count = isTotal(e.progression_mode) ? e.sets.filter(isNormal).length || 1 : 1;
    const each = reps ?? (goal && Math.max(1, Math.round(goal / count)));
    return each === null ? null : { timed: false, repsMin: each, repsMax: each };
  }
  const repsMax = goal ?? reps;
  if (repsMax === null) return null;
  return { timed: false, repsMin: Math.min((isProgram && reps) || repsMax, repsMax), repsMax };
}

/** How `routineExercise` starts the exercise, so what `fromPreset` gave for a preset that says
 * nothing. */
const usualOf = ({ catalogId, ownId, name, timed }: RoutineExercise): RoutineExercise =>
  routineExercise(
    (catalogId !== null && byId(catalogId)) || {
      id: ownId ?? "",
      name,
      muscles: null,
      equipment: [],
      metric: timed ? "duration" : "reps",
    },
  );

const isUsualCount = (e: RoutineExercise): boolean => {
  const { sets, restSeconds } = usualOf(e);
  return e.sets === sets && e.restSeconds === restSeconds;
};

/** Nobody changed the range on the phone, so what the preset says about it stays. */
function isSameRange(e: RoutineExercise, original: PresetExercise): boolean {
  const first = original.sets.find(isNormal);
  const said = rangeIn(original);
  // The sets that we add to an exercise without any need our range
  if (!said && !first && !isUsualCount(e)) return false;
  const old = said ?? usualOf(e);
  return (
    old.timed === e.timed &&
    old.repsMin === e.repsMin &&
    old.repsMax === e.repsMax &&
    (sentenceIn(first?.notes) !== null) === (e.program !== null)
  );
}

type Counting = Pick<SentExercise, "progression_mode" | "rep_range_min" | "rep_goal">;

function countingOf(e: RoutineExercise): Counting {
  if (e.timed || e.program) {
    return { progression_mode: "manual", rep_range_min: null, rep_goal: e.repsMax };
  }
  if (e.repsMin < e.repsMax) {
    return {
      progression_mode: "double_progression",
      rep_range_min: e.repsMin,
      rep_goal: e.repsMax,
    };
  }
  // `rep_goal` would count the reps of all sets together
  return { progression_mode: "fixed", rep_range_min: null, rep_goal: e.repsMax };
}

/** Another number of sets changes a total with it, else 24 would stay the goal for 2 sets of 8. */
function totalFor(e: RoutineExercise, goal: number, normal: PresetExercise["sets"]): number {
  const last = normal.at(-1);
  if (!last || normal.length === e.sets) return goal;
  // Without reps in the sets, the total alone says how many each one has
  if (positive(normal[0]?.reps) === null) return e.repsMax * e.sets;
  const repsIn = (count: number) =>
    Array.from({ length: count }, (_, i) => positive((normal[i] ?? last).reps) ?? e.repsMax).reduce(
      (sum, reps) => sum + reps,
      0,
    );
  return Math.max(1, Math.round((goal * repsIn(e.sets)) / repsIn(normal.length)));
}

function mergedCounting(e: RoutineExercise, original: PresetExercise, keepsRange: boolean) {
  const { progression_mode, rep_range_min, rep_goal } = original;
  if (keepsRange) {
    const goal = positive(rep_goal);
    const isShared = goal !== null && !e.timed && !e.program && isTotal(progression_mode);
    return {
      progression_mode,
      rep_range_min: positive(rep_range_min),
      rep_goal: isShared ? totalFor(e, goal, original.sets.filter(isNormal)) : goal,
    };
  }
  const ours = countingOf(e);
  // For us `rep_goal` and `step_load` are one number too, so another number is no reason to lose them
  const old = rangeIn(original);
  const isOneNumber =
    old !== null &&
    !old.timed &&
    progression_mode !== "double_progression" &&
    !sentenceIn(original.sets.find(isNormal)?.notes);
  if (ours.progression_mode !== "fixed" || !isOneNumber) return ours;
  return {
    progression_mode,
    rep_range_min: positive(rep_range_min),
    rep_goal: isTotal(progression_mode) ? e.repsMax * e.sets : e.repsMax,
  };
}

function incrementOf(
  { stepKg }: RoutineExercise,
  original: PresetExercise | undefined,
  mode: Mode,
): Pick<SentExercise, "increment_type" | "increment_value"> {
  const { progression_mode, increment_type, increment_value } = original ?? {};
  // We have no word for more reps, and `stepIn` leaves out the step of the server. In another mode
  // the server would read the reps as kg
  const wasReps = countsReps(progression_mode, increment_type);
  const isServerStep = increment_type === "weight" && increment_value === SERVER_STEP_KG;
  const isSame = increment_type != null && increment_value === stepKg;
  if (wasReps ? countsReps(mode, increment_type) : isSame || (isServerStep && stepKg === 0)) {
    return { increment_type, increment_value: positive(increment_value) };
  }
  return stepKg > 0
    ? { increment_type: "weight", increment_value: stepKg }
    : { increment_type: null, increment_value: null };
}

function stepIn(e: PresetExercise, usual: number, isOurs: boolean): number {
  const step = positive(e.increment_value);
  // We never send `reps`, so somebody chose it on the web
  if (countsReps(e.progression_mode, e.increment_type)) return usual;
  if (e.increment_type != null && step !== null) {
    // Else every push-up would ask for a weight. One that has a weight already can go up
    const hasWeight = e.sets.some(({ weight }) => positive(weight) !== null);
    return usual === 0 && e.increment_type === "weight" && step === SERVER_STEP_KG && !hasWeight
      ? 0
      : step;
  }
  return isOurs ? 0 : usual;
}

// The sets

function newSet(e: RoutineExercise): Omit<SentSet, "set_number"> {
  return {
    set_type: "normal",
    ...(e.timed ? { duration: e.repsMin, reps: null } : { reps: e.repsMin }),
    rest_time: e.restSeconds,
    weight: null,
  };
}

/** The sets of the original, with as many normal ones as we have. */
function withCount(sets: SentSet[], e: RoutineExercise, keepsRange: boolean): SentSet[] {
  const normal = sets.filter(isNormal);
  const last = normal.at(-1);
  // `fromPreset` gives the usual number when there is none, so nobody chose it
  if (!last && keepsRange && isUsualCount(e)) return sets;
  // Without a normal set the new ones go after the warm-up
  const isBefore = (set: SentSet) => (last ? isNormal(set) : /^warm/i.test(set.set_type ?? ""));
  const end = sets.findLastIndex(isBefore) + 1;
  // Only the first set says which program it is
  const copy = last && { ...last };
  if (copy && sentenceIn(copy.notes)) copy.notes = withoutSentence(copy.notes);
  const added = Array.from({ length: Math.max(0, e.sets - normal.length) }, () => ({
    ...(copy ?? { ...newSet(e), set_number: 1 }),
  }));
  const dropped = new Set(normal.slice(e.sets));
  return [...sets.slice(0, end), ...added, ...sets.slice(end)].filter((set) => !dropped.has(set));
}

function mergedSets(e: RoutineExercise, original: PresetExercise, keepsRange: boolean): SentSet[] {
  const first = original.sets.find(isNormal);
  const oldRest = first?.rest_time ?? usualOf(e).restSeconds;
  const isInRange = (reps: number | null | undefined) =>
    !e.program && reps != null && reps >= e.repsMin && reps <= e.repsMax;
  const isInSeconds = ({ reps, duration }: SentSet) =>
    positive(reps) === null && duration != null && duration >= e.repsMin && duration <= e.repsMax;
  const merge = (set: SentSet): SentSet => {
    if (!isNormal(set)) return set;
    const next = { ...set };
    if (e.restSeconds !== oldRest) next.rest_time = e.restSeconds;
    if (keepsRange) return next;
    if (e.timed) {
      // The first one says where the range begins, and the ones like it go with it
      const keeps = isInSeconds(set) && set.duration !== first?.duration;
      return { ...next, duration: keeps ? set.duration : e.repsMin, reps: null };
    }
    return isInRange(set.reps) ? next : { ...next, reps: e.repsMin };
  };
  return withCount(
    original.sets.map((set) => pick(presetSetFields, set)),
    e,
    keepsRange,
  ).map(merge);
}

function toPresetExercise(
  e: RoutineExercise,
  place: number,
  serverId: string,
  start: ProgramStart | undefined,
  original: PresetExercise | undefined,
): SentExercise {
  const keepsRange = original !== undefined && isSameRange(e, original);
  const sets = original
    ? mergedSets(e, original, keepsRange)
    : Array.from({ length: e.sets }, () => ({ ...newSet(e), set_number: 1 }));
  const first = sets.find(isNormal);
  const notes = notesFor(first?.notes, e.program, start);
  const counting = original ? mergedCounting(e, original, keepsRange) : countingOf(e);
  return {
    ...(original && pick(presetExerciseExtras, original)),
    exercise_id: serverId,
    sort_order: place,
    superset_group: e.supersetGroup,
    ...counting,
    ...incrementOf(e, original, counting.progression_mode),
    sets: sets.map((set, i) => ({
      ...set,
      ...(set === first && notes !== undefined && { notes }),
      set_number: i + 1,
    })),
  };
}

/**
 * The body of a request. `original` is the preset as the server has it, null for a new one. `keyOf`
 * gives our key for an id of the server, because two exercises there can be one of ours.
 */
export function toPreset(
  { routine, starts }: RoutineWithStarts,
  serverIdOf: (key: string) => string,
  original: WorkoutPreset | null,
  ourKeyOf: (serverId: string) => string | null = () => null,
): WorkoutPresetCreatePayload {
  if (routine.sport !== "lift") throw new Error("Only a lift routine can be a preset");
  const left = [...(original?.exercises ?? [])];
  /** The first one of ours belongs to the first one there. */
  const takeOriginal = (key: string, serverId: string) => {
    const at = left.findIndex(
      ({ exercise_id }) => exercise_id === serverId || ourKeyOf(exercise_id) === key,
    );
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  return {
    name: routine.name,
    description: withMark(original?.description ?? null, routine.id),
    is_public: original?.is_public ?? false,
    workout_format: original?.workout_format ?? "standard",
    time_cap_seconds: positive(original?.time_cap_seconds),
    exercises: routine.exercises.map((e, i) => {
      const key = keyOf(e);
      const serverId = serverIdOf(key);
      const old = takeOriginal(key, serverId);
      return toPresetExercise(e, i, old?.exercise_id ?? serverId, starts[key], old);
    }),
  };
}

/** `id` is the one of our routine. `exerciseOf` gives the exercise as `routineExercise` makes it,
 * and what the preset doesn't say stays like that. */
export function fromPreset(
  p: WorkoutPreset,
  exerciseOf: (serverId: string) => RoutineExercise,
  id: string,
): RoutineWithStarts {
  const isOurs = routineIdIn(p.description) !== null;
  const starts: Record<string, ProgramStart> = {};
  const exercises = p.exercises.map((e): RoutineExercise => {
    const usual = exerciseOf(e.exercise_id);
    const normal = e.sets.filter(isNormal);
    const sentence = sentenceIn(normal[0]?.notes);
    if (sentence?.start) starts[keyOf(usual)] = sentence.start;
    return {
      ...usual,
      ...rangeIn(e),
      sets: normal.length || usual.sets,
      restSeconds: normal[0]?.rest_time ?? usual.restSeconds,
      stepKg: stepIn(e, usual.stepKg, isOurs),
      supersetGroup: e.superset_group,
      program: sentence?.program ?? null,
    };
  });
  return { routine: { id, name: p.name, folder: null, sport: "lift", exercises }, starts };
}
