/**
 * The plan file, both ways: `sparkyfitness.workout-program` version 1, so one file works in
 * SparkyFitness and here. A file comes from anywhere, so nothing in it is trusted.
 */
import { z } from "zod";
import { byId, CATALOG, type CatalogExercise } from "../catalog/types";
import { newUuid } from "../newUuid";
import { isHelp } from "./assisted";
import { onlyPairs } from "./draft";
import { PARTS } from "./poolParts";
import { intensityAt, poolPartOf } from "./poolSession";
import type { PoolPart, PoolPartId } from "./poolTypes";
import {
  MOST_SETS,
  type OwnExercise,
  routineExercise,
  type Routine,
  type RoutineExercise,
} from "./routineTypes";
import type { Plan } from "./week";

const FORMAT = "sparkyfitness.workout-program";
const SOURCE = "sparkylifting";
const POOL = "pool:";
/** An own exercise, which only the phone that wrote the file knows. */
const OWN = "own:";
/** Far more than a full plan takes. It is checked before the text is read. */
const MAX_CHARACTERS = 1_000_000;

const key = z.string().trim().min(1).max(40);
const name = z.string().trim().min(1).max(200);
const shortText = z.string().trim().max(200).nullish();
const longText = z.string().trim().max(2000).nullish();
/** A field that only our copies have. In another file a wrong one is left out, and the plan is read. */
const ours = <T extends z.ZodType>(field: T) => field.optional().catch(undefined);
const whole = (min: number, max: number) => z.number().int().min(min).max(max).nullish();

const setSchema = z.object({
  setNumber: whole(1, 1000),
  setType: shortText,
  reps: whole(0, 1000),
  weight: z.number().min(-1000).max(1000).nullish(),
  duration: whole(0, 3600),
  distance: z.number().min(0).max(10).nullish(),
  restTime: whole(0, 3600),
  /** The intensity of a part of the pool, as 5 to 10. */
  rpe: z.number().min(0).max(10).nullish(),
  /** A throw of the throwing ladder. */
  step: ours(z.literal(true)),
});

const presetExerciseSchema = z.object({
  exercise: key,
  supersetGroup: whole(0, 1000),
  progressionMode: shortText,
  repRangeMin: whole(1, 100),
  repGoal: whole(1, 1000),
  incrementType: z.enum(["weight", "reps"]).nullish(),
  incrementValue: z.number().positive().max(100).nullish(),
  /** A weight step that `incrementValue` can't say. */
  stepKg: ours(z.number().min(0).max(100)),
  program: ours(
    z.object({
      kind: z.enum(["t1", "t2", "t3", "w531"]),
      back: z.enum(["fsl", "bbb"]).optional(),
    }),
  ),
  sets: z.array(setSchema).max(50),
});

const fileSchema = z
  .object({
    format: z.literal(FORMAT),
    version: z.literal(1),
    exercises: z.array(z.object({ key, name, source: shortText, sourceId: shortText })).max(200),
    presets: z
      .array(
        z.object({
          key,
          name,
          description: longText,
          /** Of a ready-made swim, so only in our files. */
          waits: shortText,
          /** Ours too, so that a routine comes back as it was. */
          folder: ours(shortText),
          sport: ours(z.enum(["swim", "polo"])),
          place: ours(z.enum(["alone", "team"])),
          goal: ours(z.enum(["endurance", "speed"])),
          source: longText,
          exercises: z.array(presetExerciseSchema).max(50),
        }),
      )
      .max(50),
    plan: z
      .object({
        name: z.string().trim().min(1).max(120),
        description: longText,
        scheduleType: z.enum(["weekly", "sequential"]),
        daysPerWeek: ours(whole(1, 7)),
        sessions: z
          .array(
            z.object({
              dayOfWeek: whole(0, 6),
              sessionIndex: whole(1, 1000),
              preset: key.optional(),
              exercise: key.optional(),
            }),
          )
          .max(100),
      })
      .nullish(),
  })
  .superRefine((file, context) => {
    for (const list of ["exercises", "presets"] as const) {
      const seen = new Set<string>();
      file[list].forEach((entry, index) => {
        if (seen.has(entry.key)) {
          context.addIssue({ code: "custom", message: "shared", path: [list, index, "key"] });
        }
        seen.add(entry.key);
      });
    }
  });

export type WorkoutProgramFile = z.infer<typeof fileSchema>;
export const workoutProgramFileSchema: z.ZodType<WorkoutProgramFile> = fileSchema;

type FileExercise = WorkoutProgramFile["exercises"][number];
type FilePreset = WorkoutProgramFile["presets"][number];
type PresetExercise = FilePreset["exercises"][number];

export type PlanDraft = {
  name: string;
  note: string;
  mode: Plan["mode"];
  /** Without one, one day for each session. */
  daysPerWeek?: number;
  /** The routines say their own folders, or else they get one with the name of the plan. */
  keepsFolders?: true;
  /** `routineId` is of a routine of the same file, and `weekday` 0 is Sunday. */
  sessions: { routineId: string; weekday: number | null }[];
};

export type PlanFileRead = {
  /** With one of these there are no routines and no plan. */
  problems: string[];
  notes: string[];
  routines: Routine[];
  plan: PlanDraft | null;
};

const failed = (...problems: string[]): PlanFileRead => ({
  problems,
  notes: [],
  routines: [],
  plan: null,
});

const INCOMPLETE = "Copy everything from the first { to the last }, or ask for the file again.";

/** The file in the text, without what stands around it, or what to do about it. */
function parse(text: string): { file: WorkoutProgramFile } | { problem: string } {
  if (text.length > MAX_CHARACTERS)
    return { problem: "This text is too long, so paste only the plan." };
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  let json: { format?: unknown; version?: unknown };
  try {
    if (start < 0 || end < start) return { problem: INCOMPLETE };
    json = JSON.parse(text.slice(start, end + 1));
  } catch {
    return { problem: INCOMPLETE };
  }
  if (json.format !== FORMAT) {
    return { problem: `This is not a plan file, so ask for the format ${FORMAT}.` };
  }
  if (json.version !== 1) return { problem: "Ask for the plan as version 1." };
  const result = fileSchema.safeParse(json);
  if (result.success) return { file: result.data };
  const [issue] = result.error.issues;
  if (issue?.code === "too_big" && issue.origin === "array") {
    return { problem: "This plan is too long, so ask for a shorter one." };
  }
  if (issue?.path.at(-1) === "distance") {
    return { problem: "Ask for distances in km, so 25 m is 0.025." };
  }
  // The path holds only our field names and places in lists, nothing out of the file
  return { problem: `Ask for the file again with a correct ${issue?.path.join(".")}.` };
}

type Exercise = CatalogExercise | OwnExercise;
type Known = { exercise: Exercise } | { part: PoolPartId };

const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// A name before an alias, and no alias that two exercises share. A search for each of 200
// unknown names would stop the app for seconds, so this is one look in a table.
const BY_ALIAS = new Map<string, CatalogExercise | null>();
for (const exercise of CATALOG) {
  for (const alias of exercise.aliases) {
    const folded = fold(alias);
    const other = BY_ALIAS.get(folded);
    BY_ALIAS.set(folded, other === undefined || other === exercise ? exercise : null);
  }
}
const BY_NAME = new Map(CATALOG.map((exercise) => [fold(exercise.name), exercise]));

function byName(wanted: string): Known | undefined {
  const folded = fold(wanted);
  const part = Object.values(PARTS).find((info) => fold(info.name) === folded);
  if (part) return { part: part.id };
  const exercise = BY_NAME.get(folded) ?? BY_ALIAS.get(folded);
  return exercise ? { exercise } : undefined;
}

function find({ name, source, sourceId }: FileExercise, own: OwnExercise[]): Known | undefined {
  if (sourceId && (!source || source === SOURCE)) {
    if (sourceId.startsWith(OWN)) {
      const exercise = own.find(({ id }) => OWN + id === sourceId);
      if (exercise) return { exercise };
    } else if (sourceId.startsWith(POOL)) {
      const part = poolPartOf(sourceId);
      if (part) return { part };
    } else {
      const exercise = byId(sourceId);
      if (exercise) return { exercise };
    }
  }
  return byName(name);
}

const workingSets = ({ sets }: PresetExercise) => sets.filter((set) => set.setType !== "warmup");

function liftExercise(exercise: Exercise, entry: PresetExercise): RoutineExercise {
  const start = routineExercise(exercise);
  const sets = workingSets(entry);
  const [first] = sets;
  const said = (start.timed ? first?.duration : first?.reps) || undefined;
  const repsMin = entry.repRangeMin ?? said ?? start.repsMin;
  const repsMax = entry.repGoal ?? said ?? start.repsMax;
  const step = entry.incrementType === "weight" ? entry.incrementValue : null;
  return {
    ...start,
    sets: sets.length || start.sets,
    restSeconds: first?.restTime ?? start.restSeconds,
    repsMin,
    repsMax: Math.max(repsMin, repsMax),
    stepKg: entry.stepKg ?? (start.stepKg && (step ?? start.stepKg)),
    program: entry.program
      ? { kind: entry.program.kind, ...(entry.program.back && { back: entry.program.back }) }
      : null,
    supersetGroup: entry.supersetGroup ?? null,
  };
}

function poolPart(id: PoolPartId, entry: PresetExercise): PoolPart {
  const { usual } = PARTS[id];
  const sets = workingSets(entry);
  const [first] = sets;
  // The part says which fields it has, and what the file doesn't say stays as usual
  return {
    ...usual,
    repeats: sets.length || usual.repeats,
    ...(usual.meters && { meters: Math.round((first?.distance ?? 0) * 1000) || usual.meters }),
    ...(usual.seconds && { seconds: first?.duration || usual.seconds }),
    ...(usual.reps && { reps: first?.reps || usual.reps }),
    restSeconds: first?.restTime ?? usual.restSeconds,
    ...intensityAt(first?.rpe),
    ...(first?.step && { step: first.step }),
  };
}

/**
 * A routine is for the gym or for the pool, so one with both becomes two. An exercise is in it
 * one time, and a part of the pool may come again.
 */
function routinesOf(preset: FilePreset, known: Map<string, Known>, notes: string[]): Routine[] {
  const lifts = new Map<Exercise, RoutineExercise>();
  const again = new Set<Exercise>();
  const parts: PoolPart[] = [];
  for (const entry of preset.exercises) {
    const found = known.get(entry.exercise);
    if (!found) continue;
    if ("part" in found) parts.push(poolPart(found.part, entry));
    else {
      const next = liftExercise(found.exercise, entry);
      const first = lifts.get(found.exercise);
      if (first) again.add(found.exercise);
      const sets = first ? Math.min(first.sets + next.sets, MOST_SETS) : next.sets;
      lifts.set(found.exercise, { ...(first ?? next), sets });
    }
  }
  for (const { name } of again) {
    notes.push(
      `“${preset.name.slice(0, 60)}” has ${name} more than once, so we add up its sets, up to ${MOST_SETS}.`,
    );
  }
  // Joining two can leave the partner of a superset alone
  const joined = [...lifts.values()];
  const exercises = again.size ? onlyPairs(joined) : joined;
  const base = () => ({ id: newUuid(), name: preset.name, folder: preset.folder ?? null });
  const routines: Routine[] = [];
  if (exercises.length) routines.push({ ...base(), sport: "lift", exercises });
  if (parts.length) {
    const polo = parts.some(({ part }) => PARTS[part].sport === "polo");
    const { waits, source, place, sport, goal } = preset;
    routines.push({
      ...base(),
      sport: polo ? "polo" : (sport ?? "swim"),
      parts,
      ...(place && { place }),
      ...(waits && Object.hasOwn(PARTS, waits) && { waits: waits as PoolPartId }),
      ...(source && { source }),
      ...(goal === "speed" && { goal }),
    });
  }
  return routines;
}

/** `own`: the own exercises of this phone. */
export function readPlanFile(text: string, own: OwnExercise[] = []): PlanFileRead {
  const parsed = parse(text);
  if ("problem" in parsed) return failed(parsed.problem);
  const { file } = parsed;
  const notes: string[] = [];
  const problems: string[] = [];

  const known = new Map<string, Known>();
  for (const exercise of file.exercises) {
    const found = find(exercise, own);
    if (found) known.set(exercise.key, found);
    else notes.push(`We don’t know “${exercise.name.slice(0, 60)}”, so we leave it out.`);
  }

  const byPreset = new Map<string, Routine[]>();
  for (const preset of file.presets) {
    const made = routinesOf(preset, known, notes);
    if (preset.exercises.some(({ exercise }) => !file.exercises.some((e) => e.key === exercise))) {
      notes.push(`“${preset.name.slice(0, 60)}” lacks an exercise, so ask for the file again.`);
    }
    byPreset.set(preset.key, made);
    if (!made.length) {
      problems.push(
        `We know no exercise in “${preset.name.slice(0, 60)}”, so ask for other names.`,
      );
    }
    if (made.length > 1) {
      notes.push(
        `“${preset.name.slice(0, 60)}” has gym and pool exercises, so it is now two routines.`,
      );
    }
  }
  if (!file.presets.length) problems.push("This file has no routine, so ask for it again.");
  // The notes name what we don’t know
  if (problems.length) return { ...failed(...problems), notes };

  const hasWeights = file.presets.some((preset) =>
    preset.exercises.some((entry) => entry.sets.some((set) => set.weight)),
  );
  if (hasWeights) notes.push("Weights in the file are left out, so enter yours at your first set.");

  const routines = [...byPreset.values()].flat();
  if (!file.plan) return { problems, notes, routines, plan: null };

  const weekly = file.plan.scheduleType === "weekly";
  const inTurn = weekly
    ? file.plan.sessions
    : [...file.plan.sessions].sort((a, b) => (a.sessionIndex ?? 0) - (b.sessionIndex ?? 0));
  const sessions = inTurn.flatMap(({ preset, dayOfWeek }) =>
    (byPreset.get(preset ?? "") ?? []).map(({ id }) => ({
      routineId: id,
      weekday: weekly ? (dayOfWeek ?? null) : null,
    })),
  );
  if (inTurn.some(({ preset }) => !byPreset.has(preset ?? ""))) {
    notes.push("Some days have no routine here, so add them yourself.");
  }
  const { daysPerWeek } = file.plan;
  const keepsFolders = file.presets.some(({ folder }) => folder !== undefined);
  const plan: PlanDraft | null = sessions.length
    ? {
        ...(daysPerWeek && { daysPerWeek }),
        ...(keepsFolders && { keepsFolders }),
        name: file.plan.name,
        note: file.plan.description ?? "",
        mode: weekly ? "fixed" : "in-order",
        sessions,
      }
    : null;
  return { problems, notes, routines, plan };
}

type FileSet = PresetExercise["sets"][number];

const setsOf = (count: number, set: Omit<FileSet, "setNumber">): FileSet[] =>
  Array.from({ length: count }, (_, index) => ({ setNumber: index + 1, ...set }));

/** A routine has no weights, so the file has none, and the app asks for them. */
function liftEntry(exercise: RoutineExercise): Omit<PresetExercise, "exercise"> {
  const { timed, repsMin, repsMax, stepKg, supersetGroup, catalogId, program } = exercise;
  // With help the weight goes down, and the file can only add weight
  const assisted = isHelp(catalogId);
  const entry = catalogId ? byId(catalogId) : undefined;
  const hasStep = entry ? entry.metrics.includes("weight") : stepKg > 0;
  return {
    ...(supersetGroup !== null && { supersetGroup }),
    ...(program && { program }),
    ...(hasStep && (assisted || stepKg === 0) && { stepKg }),
    ...(!timed && repsMax > repsMin && { progressionMode: "double_progression" }),
    // SparkyFitness takes no bottom above 100
    ...(repsMin <= 100 && { repRangeMin: repsMin }),
    // A long hold passes the 1000 that both apps take
    repGoal: Math.min(repsMax, 1000),
    ...(stepKg > 0 && !assisted && { incrementType: "weight", incrementValue: stepKg }),
    sets: setsOf(exercise.sets, {
      ...(timed ? { duration: repsMin } : { reps: repsMin }),
      restTime: exercise.restSeconds,
    }),
  };
}

function partEntry(part: PoolPart): Omit<PresetExercise, "exercise"> {
  const { repeats, meters, seconds, reps, restSeconds } = part;
  return {
    sets: setsOf(repeats, {
      ...(meters && { distance: meters / 1000 }),
      ...(seconds && { duration: seconds }),
      ...(reps && { reps }),
      restTime: restSeconds,
      ...(part.intensity && { rpe: part.intensity / 10 }),
      ...(part.step && { step: part.step }),
    }),
  };
}

/**
 * The routines of the plan as they are built. What changes for today, because of a pain or an
 * injury, is never in them, so this takes no body.
 */
export function writePlanFile(routines: Routine[], plan: Plan): WorkoutProgramFile {
  const byRoutineId = new Map(routines.map((routine) => [routine.id, routine]));
  const planned = plan.order.flatMap((id) => {
    const routine = byRoutineId.get(id);
    const items = routine && (routine.sport === "lift" ? routine.exercises : routine.parts);
    return routine && items?.length ? [routine] : [];
  });

  const exercises = new Map<string, FileExercise>();
  const keyOf = (id: string, name: string, sourceId: string | null) => {
    const entry = exercises.get(id) ?? {
      key: `e${exercises.size + 1}`,
      name: name.slice(0, 200),
      source: sourceId && SOURCE,
      sourceId,
    };
    exercises.set(id, entry);
    return entry.key;
  };

  const keys = new Map<string, string>();
  const presets: FilePreset[] = [...new Set(planned)].map((routine, index) => {
    keys.set(routine.id, `r${index + 1}`);
    return {
      key: `r${index + 1}`,
      name: routine.name.slice(0, 200),
      folder: routine.folder,
      ...(routine.sport !== "lift" && {
        sport: routine.sport,
        place: routine.place,
        goal: routine.goal,
        waits: routine.waits,
        source: routine.source,
      }),
      exercises:
        routine.sport === "lift"
          ? routine.exercises.map((item) => ({
              exercise: keyOf(
                item.catalogId ?? OWN + item.ownId,
                item.name,
                item.catalogId ?? OWN + item.ownId,
              ),
              ...liftEntry(item),
            }))
          : routine.parts.map((part) => ({
              exercise: keyOf(POOL + part.part, PARTS[part.part].name, POOL + part.part),
              ...partEntry(part),
            })),
    };
  });

  const fixed = plan.mode === "fixed" && planned.some(({ id }) => plan.weekday[id] !== undefined);
  return {
    format: FORMAT,
    version: 1,
    exercises: [...exercises.values()],
    presets,
    plan: {
      name: "My SparkyLifting plan",
      scheduleType: fixed ? "weekly" : "sequential",
      daysPerWeek: plan.daysPerWeek,
      sessions: fixed
        ? [...new Set(planned)].flatMap(({ id }) =>
            plan.weekday[id] === undefined
              ? []
              : [{ dayOfWeek: plan.weekday[id], preset: keys.get(id) }],
          )
        : planned.map(({ id }, index) => ({ sessionIndex: index + 1, preset: keys.get(id) })),
    },
  };
}
