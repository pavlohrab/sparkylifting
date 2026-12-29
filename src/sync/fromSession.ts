/** A workout of SparkyFitness as one of ours, for those that were made elsewhere. */
import type { DoneExercise, DoneSet, Feel, PainSaid, WorkoutRecord } from "../core/workoutTypes";
import { poolPartOf } from "../core/poolSession";
import { timeIn } from "./partTime";
import { poolSportOf } from "./poolPreset";
import type { ExerciseSessionResponse, WorkoutSessionFeedbackResponse } from "./serverTypes";

const METERS_PER_KM = 1000;
const MINUTE_MS = 60_000;

type Entry = Extract<ExerciseSessionResponse, { type: "preset" }>["exercises"][number];
type ServerSet = Entry["sets"][number];
type Difficulty = NonNullable<WorkoutSessionFeedbackResponse["session"]>["difficulty"];

const FEEL: Record<NonNullable<Difficulty>, Feel> = {
  too_easy: "easy",
  just_right: "ok",
  too_hard: "hard",
};

const iso = (time: string | null | undefined): string | null =>
  time ? new Date(time).toISOString() : null;

/** `drop` sets are left as they are, only their type tells them apart. */
const isWarmup = (type: string | null): boolean => /^warm[^a-z]*up/i.test(type ?? "");

function toSet(s: ServerSet): DoneSet {
  return {
    kg: s.weight ?? 0,
    reps: s.reps,
    seconds: s.duration,
    // Rounded, because 8.047 km isn't 8047.000000000001 m
    meters: s.distance == null ? null : Math.round(s.distance * METERS_PER_KM * 100) / 100,
    warmup: isWarmup(s.set_type),
    setType: s.set_type,
    restSeconds: s.rest_time,
    rir: s.rir ?? null,
    rpe: s.rpe,
    startedAt: iso(s.started_at),
    completedAt: iso(s.completed_at),
  };
}

/** A time on the last length of a part in the pool alone is that of its last repeat. */
function withLast(sets: DoneSet[], key: string | null): { sets: DoneSet[]; last?: number } {
  const [end, ...others] = [...sets].reverse();
  const isLast =
    !!key &&
    poolPartOf(key) !== null &&
    !!end?.meters &&
    end.meters <= 50 &&
    !!end.seconds &&
    others.every((set) => !set.seconds);
  if (!isLast) return { sets };
  return { sets: sets.with(-1, { ...end, seconds: null }), last: end.seconds! };
}

/** The session's answer. Without one, one exercise that was too hard keeps the weights from going up. */
function feelOf(f: WorkoutSessionFeedbackResponse | null): Feel | null {
  const said = f?.session?.difficulty;
  if (said) return FEEL[said];
  return f?.exercises.some((e) => e.difficulty === "too_hard") ? "hard" : null;
}

/**
 * As at a finish in this app: the drop sets count, and with no working set done, those that were
 * there to do come with the pain, so that the next weight goes down from them.
 */
function painOf(done: DoneSet[], all: ServerSet[]): PainSaid {
  const after = done.filter((set) => !set.warmup).length;
  const open = after ? [] : all.map(toSet).filter((set) => !set.warmup);
  return { after, bar: open.map(({ kg, reps, seconds }) => ({ kg, reps, seconds })) };
}

/** `later`: not finished yet. `null`: nothing to show. `allDone`: also the sets not checked off. */
export function fromSession(
  s: ExerciseSessionResponse,
  f: WorkoutSessionFeedbackResponse | null,
  keyOf: (serverId: string) => string | null,
  routineIdOf: (presetId: string) => string | null,
  allDone = false,
): WorkoutRecord | "later" | null {
  if (s.type === "preset" && (s.status === "planned" || s.status === "in_progress")) return "later";
  const entries: Entry[] = s.type === "preset" ? s.exercises : [s];
  const all = entries.flatMap((e) => e.sets);
  const hurt = new Set(f?.exercises.filter((e) => e.pain).map((e) => e.exercise_entry_id));
  // A pain that no exercise here has: of the workout, or of an exercise that isn't there
  const unplaced =
    [...hurt].some((id) => !entries.some((e) => e.id === id)) ||
    (!!f?.session?.pain && !entries.some((e) => hurt.has(e.id)));
  // A pain without any set still keeps the weight from going up
  if (!all.length && !hurt.size && !unplaced) return null;

  // When sets were checked off, the others weren't done. An import checks none off.
  const checked = !allDone && all.some((set) => set.completed_at);
  const exercises = entries.flatMap((e): DoneExercise[] => {
    const ordered = [...e.sets].sort((a, b) => a.set_number - b.set_number);
    const read = ordered.filter((set) => !checked || set.completed_at).map(toSet);
    const pain = hurt.has(e.id) ? painOf(read, ordered) : null;
    // With a pain of nobody, one without sets may be the one that hurt
    if (!read.length && !pain && !unplaced) return [];
    const name = e.exercise_snapshot?.name ?? (s.type === "individual" ? s.name : null) ?? "";
    const key = e.exercise_id === null ? null : keyOf(e.exercise_id);
    const { sets, last } = withLast(read, key);
    const isPart = key !== null && poolPartOf(key) !== null;
    const time = isPart && timeIn((e as Entry & { notes?: string | null }).notes);
    return [
      {
        entryId: e.id,
        key: key ?? `gone:${name.toLowerCase()}`,
        name,
        supersetGroup: e.superset_group,
        pain,
        state: null,
        program: false,
        planned: sets.length,
        asked: null,
        full: null,
        ...(last && { last }),
        ...(time && { seconds: time }),
        sets,
      },
    ];
  });
  if (!exercises.length) return null;

  const times = (values: (string | null | undefined)[]) =>
    values.flatMap((time) => (time ? [Date.parse(time)] : []));
  const completed = times(all.map((set) => set.completed_at));
  const began = times(all.flatMap((set) => [set.started_at, set.completed_at]));
  const start = began.length ? Math.min(...began) : times([s.created_at])[0];
  const minutes = s.type === "preset" ? s.total_duration_minutes : s.duration_minutes;
  const end =
    times([s.type === "preset" ? s.finished_at : null])[0] ??
    (completed.length ? Math.max(...completed) : undefined) ??
    (start === undefined ? undefined : start + minutes * MINUTE_MS);
  const day = s.entry_date?.slice(0, 10) ?? localDay(start ?? end);
  if (day === null) return null;
  // Local noon, so that the time stays on that day
  const noon = Date.parse(`${day}T12:00:00`);
  const startedAt = new Date(start ?? end ?? noon).toISOString();

  const sport = poolSportOf(exercises.map((e) => e.key)) ?? "lift";
  // As we send a swim: all of it with the first part. Other numbers are guesses of the server.
  const [kcal, ...others] = entries.map(
    (e) => (e as Entry & { calories_burned?: number | null }).calories_burned,
  );
  const isOurs = sport !== "lift" && typeof kcal === "number" && others.every((one) => one === 0);

  return {
    ...(isOurs && { kcal }),
    id: s.id,
    date: day,
    startedAt,
    finishedAt: new Date(end ?? noon).toISOString(),
    name: s.name ?? exercises[0]!.name,
    sport,
    routineId:
      s.type === "preset" && s.workout_preset_id !== null
        ? routineIdOf(String(s.workout_preset_id))
        : null,
    feel: feelOf(f),
    pain: unplaced,
    exercises,
  };
}

function localDay(time: number | undefined): string | null {
  if (time === undefined) return null;
  const d = new Date(time);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
