/**
 * A pool routine as a preset of SparkyFitness, and back: an exercise for each part and a set for
 * each repeat. Where it is swum stays on the phone.
 */
import { intensityOf, PARTS } from "../core/poolParts";
import { fromPoolSession, poolExercise, poolPartOf } from "../core/poolSession";
import type { PoolPart, PoolPartId } from "../core/poolTypes";
import type { PoolRoutine } from "../core/routineTypes";
import { pick, positive, withMark } from "./routineBody";
import { presetExerciseExtras, presetSetFields } from "./serverTypes";
import type { WorkoutPreset, WorkoutPresetCreatePayload } from "./serverTypes";

const METERS_PER_KM = 1000;

// The preset has no field for it, and without it a new phone would start the routine at once
const WAITS = /^Not while "(.+)" loads an injured shoulder or arm\.$/;

const waitsIn = (line: string): PoolPartId | null => {
  const name = WAITS.exec(line.trim())?.[1];
  const ids = Object.keys(PARTS) as PoolPartId[];
  return ids.find((id) => PARTS[id].name === name) ?? null;
};

const SPEED = "Goal: speed.";

function withWaits(
  description: string | null,
  waits: PoolPartId | undefined,
  goal: PoolRoutine["goal"],
): string | null {
  const others = (description ?? "")
    .split("\n")
    .filter((line) => waitsIn(line) === null && line.trim() !== SPEED);
  const line = waits ? [`Not while "${PARTS[waits].name}" loads an injured shoulder or arm.`] : [];
  if (goal === "speed") line.push(SPEED);
  return [...others, ...line].filter(Boolean).join("\n") || null;
}

const sportOf = (keys: string[]) => (keys.some((key) => key.endsWith(":polo")) ? "polo" : "swim");

/** The sport of exercises with these keys, when every one is of the pool. */
export function poolSportOf(keys: (string | null)[]): "swim" | "polo" | null {
  const inPool = keys.every((key): key is string => key !== null && poolPartOf(key) !== null);
  return inPool && keys.length ? sportOf(keys) : null;
}

export const poolKeys = ({ parts, sport }: PoolRoutine): string[] =>
  parts.map((part) => poolExercise(part.part, sport).sourceId);

const isOurNote = (note: string | null | undefined) => !note || /^\d+%$/.test(note);

/**
 * The body of a request. What the preset has besides our parts goes back, such as a note or an
 * exercise that was added on the web, because the server deletes what we don't send.
 */
export function toPoolPreset(
  routine: PoolRoutine,
  serverIdOf: (key: string) => string,
  original: WorkoutPreset | null,
  ourKeyOf: (serverId: string) => string | null,
): WorkoutPresetCreatePayload {
  const left = [...(original?.exercises ?? [])];
  const keys = poolKeys(routine);
  const parts = routine.parts.map((part, i) => {
    const serverId = serverIdOf(keys[i]!);
    const at = left.findIndex(
      (e) => e.exercise_id === serverId || ourKeyOf(e.exercise_id) === keys[i],
    );
    const old = at < 0 ? undefined : left.splice(at, 1)[0];
    return {
      ...(old && pick(presetExerciseExtras, old)),
      exercise_id: old?.exercise_id ?? serverId,
      superset_group: old?.superset_group ?? null,
      progression_mode: "manual" as const,
      sets: Array.from({ length: part.repeats }, (_, set) => ({
        ...(old?.sets[set] && pick(presetSetFields, old.sets[set])),
        set_number: set + 1,
        set_type: old?.sets[set]?.set_type ?? "normal",
        distance: part.meters ? part.meters / METERS_PER_KM : null,
        duration: part.seconds ?? null,
        reps: part.reps ?? null,
        rest_time: part.restSeconds,
        // A preset has no rpe, so the intensity is the note of the set
        ...(part.intensity && isOurNote(old?.sets[set]?.notes) && { notes: `${part.intensity}%` }),
      })),
    };
  });
  // Not a part that was taken out here
  const theirs = left.filter((e) => poolPartOf(ourKeyOf(e.exercise_id) ?? "") === null);
  return {
    name: routine.name,
    description: withMark(
      withWaits(original?.description ?? null, routine.waits, routine.goal),
      routine.id,
    ),
    is_public: original?.is_public ?? false,
    workout_format: original?.workout_format ?? "standard",
    time_cap_seconds: positive(original?.time_cap_seconds),
    exercises: [
      ...parts,
      ...theirs.map((e) => ({
        ...pick(presetExerciseExtras, e),
        exercise_id: e.exercise_id,
        superset_group: e.superset_group,
        progression_mode: e.progression_mode,
        sets: e.sets.map((set) => pick(presetSetFields, set)),
      })),
    ].map((e, i) => ({ ...e, sort_order: i })),
  };
}

type PresetSet = WorkoutPreset["exercises"][number]["sets"][number];

/** Sets that differ become parts of their own. */
function partsOf(key: string, part: PoolPartId, sets: PresetSet[]): PoolPart[] {
  const exercise = poolExercise(part, sportOf([key]));
  const done = sets.map((set) => ({
    meters: set.distance ? Math.round(set.distance * METERS_PER_KM * 100) / 100 : null,
    seconds: set.duration ?? null,
    reps: set.reps ?? null,
    rpe: isOurNote(set.notes) && set.notes ? parseInt(set.notes, 10) / 10 : null,
    restSeconds: set.rest_time ?? PARTS[part].usual.restSeconds,
    // A routine was never swum
    startedAt: "",
    completedAt: "",
  }));
  return fromPoolSession([{ exercise, sets: done }]).map(({ done: _, ok: __, ...swum }) => swum);
}

const targetKey = (part: PoolPart) => `${part.part} ${part.meters} ${intensityOf(part)}`;

/** Of a throwing step. With another dose it is no step, and waits like any other throw. */
const doseKey = ({ part, repeats, reps }: PoolPart) => `${part} ${repeats} ${reps}`;

/**
 * Null when the preset isn't one of the pool. `old` is the routine as the phone has it, and what
 * the preset can't say stays: the folder, the place and which throws are steps.
 */
export function fromPoolPreset(
  p: WorkoutPreset,
  keyOf: (serverId: string) => string | null,
  id: string,
  old?: PoolRoutine,
): PoolRoutine | null {
  const keys = p.exercises.map((e) => keyOf(e.exercise_id));
  const sport = poolSportOf(keys);
  if (!sport) return null;
  const parts = p.exercises.flatMap((e, i) => partsOf(keys[i]!, poolPartOf(keys[i]!)!, e.sets));
  const steps = new Set(old?.parts.filter((part) => part.step).map(doseKey));
  const waits = (p.description ?? "")
    .split("\n")
    .map(waitsIn)
    .find((id) => id !== null);
  const isSpeedy = (p.description ?? "").split("\n").some((line) => line.trim() === SPEED);
  // The preset has no place for a target, so the one of the phone stays with its part
  const targets = new Map(
    old?.parts.flatMap((part) => (part.target ? [[targetKey(part), part.target]] : [])),
  );
  const { goal: _, ...kept } = old ?? {};
  return {
    ...kept,
    id,
    name: p.name,
    folder: old?.folder ?? null,
    sport,
    ...(waits && { waits }),
    ...(isSpeedy && { goal: "speed" }),
    parts: parts.map((part) => {
      const target = targets.get(targetKey(part));
      const step = steps.has(doseKey(part));
      return { ...part, ...(step && { step }), ...(target && { target }) };
    }),
  };
}
