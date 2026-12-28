/**
 * A routine of ours as a preset of SparkyFitness, and back. An edit changes only what differs from
 * the preset, because the server deletes everything that we don't send again.
 */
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
const positive = (value: number | null | undefined): number | null =>
  value != null && value > 0 ? value : null;

/** Only the fields of a request. An answer has more, and the ones that are missing stay missing. */
function pick<K extends string, T extends { [key in K]?: unknown }>(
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

function withMark(description: string | null, id: string): string {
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
  const repsMax = goal ?? reps;
  if (repsMax === null) return null;
  const isProgram = sentenceIn(first?.notes) !== null;
  return { timed: false, repsMin: Math.min((isProgram && reps) || repsMax, repsMax), repsMax };
}

/** The range that `routineExercise` starts every exercise with, so the one of a preset that says
 * nothing. */
function usualRange(timed: boolean): Range {
  const metric = timed ? "duration" : "reps";
  const { repsMin, repsMax } = routineExercise({
    id: "",
    name: "",
    muscles: null,
    equipment: [],
    metric,
  });
  return { timed, repsMin, repsMax };
}

/** Nobody changed the range on the phone, so what the preset says about it stays. */
function isSameRange(e: RoutineExercise, original: PresetExercise): boolean {
  const first = original.sets.find(isNormal);
  if (!first) return false;
  const old = rangeIn(original) ?? usualRange(e.timed);
  return (
    old.timed === e.timed &&
    old.repsMin === e.repsMin &&
    old.repsMax === e.repsMax &&
    (sentenceIn(first.notes) !== null) === (e.program !== null)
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
  return { progression_mode: "rep_goal", rep_range_min: null, rep_goal: e.repsMax };
}

function mergedCounting(e: RoutineExercise, original: PresetExercise, keepsRange: boolean) {
  const { progression_mode, rep_range_min, rep_goal } = original;
  if (keepsRange) {
    return {
      progression_mode,
      rep_range_min: positive(rep_range_min),
      rep_goal: positive(rep_goal),
    };
  }
  const ours = countingOf(e);
  // For us `fixed` and `step_load` are one number too, so another number is no reason to lose them
  const old = rangeIn(original);
  const isOneNumber =
    old !== null &&
    !old.timed &&
    progression_mode !== "double_progression" &&
    !sentenceIn(original.sets.find(isNormal)?.notes);
  return ours.progression_mode === "rep_goal" && isOneNumber
    ? { ...ours, progression_mode, rep_range_min: positive(rep_range_min) }
    : ours;
}

function incrementOf(
  { stepKg }: RoutineExercise,
  original: PresetExercise | undefined,
): Pick<SentExercise, "increment_type" | "increment_value"> {
  const { increment_type, increment_value } = original ?? {};
  // We have no word for more reps, and `stepIn` leaves out the step of the server
  const isServerStep = increment_type === "weight" && increment_value === SERVER_STEP_KG;
  if (increment_type === "reps" || (isServerStep && stepKg === 0)) {
    return { increment_type, increment_value: positive(increment_value) };
  }
  return stepKg > 0
    ? { increment_type: "weight", increment_value: stepKg }
    : { increment_type: null, increment_value: null };
}

function stepIn(e: PresetExercise, usual: number, isOurs: boolean): number {
  const step = positive(e.increment_value);
  if (e.increment_type === "weight" && step !== null) {
    // Else every push-up would ask for a weight
    return usual === 0 && step === SERVER_STEP_KG ? 0 : step;
  }
  // We never send `reps`, so somebody chose it on the web
  return isOurs && e.increment_type !== "reps" ? 0 : usual;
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
function withCount(sets: SentSet[], e: RoutineExercise): SentSet[] {
  const normal = sets.filter(isNormal);
  const last = normal.at(-1);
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
  const oldRest = original.sets.find(isNormal)?.rest_time;
  const isInRange = (reps: number | null | undefined) =>
    !e.program && reps != null && reps >= e.repsMin && reps <= e.repsMax;
  const merge = (set: SentSet): SentSet => {
    if (!isNormal(set)) return set;
    const next = { ...set, set_type: set.set_type ?? "normal" };
    // Without a rest in the first set we can't know that it was changed, so we only fill gaps
    const keepsRest = oldRest == null ? set.rest_time != null : oldRest === e.restSeconds;
    if (!keepsRest) next.rest_time = e.restSeconds;
    if (keepsRange) return next;
    if (e.timed) return { ...next, duration: e.repsMin, reps: null };
    return isInRange(set.reps) ? next : { ...next, reps: e.repsMin };
  };
  return withCount(
    original.sets.map((set) => pick(presetSetFields, set)),
    e,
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
  return {
    ...(original && pick(presetExerciseExtras, original)),
    exercise_id: serverId,
    sort_order: place,
    superset_group: e.supersetGroup,
    ...(original ? mergedCounting(e, original, keepsRange) : countingOf(e)),
    ...incrementOf(e, original),
    sets: sets.map((set, i) => ({
      ...set,
      ...(set === first && notes !== undefined && { notes }),
      set_number: i + 1,
    })),
  };
}

/** The body of a request. `original` is the preset as the server has it, null for a new one. */
export function toPreset(
  { routine, starts }: RoutineWithStarts,
  serverIdOf: (key: string) => string,
  original: WorkoutPreset | null,
): WorkoutPresetCreatePayload {
  if (routine.sport !== "lift") throw new Error("Only a lift routine can be a preset");
  const left = [...(original?.exercises ?? [])];
  /** The first one of ours belongs to the first one there. */
  const takeOriginal = (serverId: string) => {
    const at = left.findIndex(({ exercise_id }) => exercise_id === serverId);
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
      return toPresetExercise(e, i, serverId, starts[key], takeOriginal(serverId));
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
