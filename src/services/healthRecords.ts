/** A finished workout as Android's Health Connect stores it. */
import {
  ExerciseSegmentType,
  ExerciseType,
  type HealthConnectRecord,
  RecordingMethod,
} from "react-native-health-connect";
import type { Record_ } from "../cardio/services/types";
import { isHelp } from "../core/assisted";
import type { Sport } from "../core/poolTypes";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../core/workoutTypes";

/** A cardio workout as this takes it: no sets, and the type of its machine. */
export type HealthWorkout = WorkoutRecord & { sessionType?: number };

/** One of the timer can be anything, so it has no machine. */
const MACHINES = {
  tread: ExerciseType.WALKING,
  ellip: ExerciseType.ELLIPTICAL,
  row: ExerciseType.ROWING_MACHINE,
  bike: ExerciseType.BIKING_STATIONARY,
  climb: ExerciseType.STAIR_CLIMBING_MACHINE,
  run: ExerciseType.RUNNING,
};

export function cardioAsWorkout(e: Record_): HealthWorkout {
  const end = new Date(Date.parse(e.startedAt) + e.done * 1000).toISOString();
  const sessionType =
    e.kind === "timer"
      ? ExerciseType.OTHER_WORKOUT
      : e.machine === "tread" && e.steps.some((s) => s.run)
        ? ExerciseType.RUNNING_TREADMILL
        : MACHINES[e.machine];
  return {
    ...{ id: e.uid, name: e.name, date: e.date, startedAt: e.startedAt },
    ...{ finishedAt: e.finishedAt ?? end, sessionType },
    ...{ sport: "lift", routineId: null, feel: null, pain: false, exercises: [] },
  };
}

/** We know no calories, so there is no record for them. */
export type HealthRecords = {
  session: HealthConnectRecord;
  distance: HealthConnectRecord | null;
};

/** The segment is one that Health Connect accepts in a session of this type. */
const TYPES: Record<Sport, { session: number; segment: number }> = {
  lift: { session: ExerciseType.STRENGTH_TRAINING, segment: ExerciseSegmentType.WEIGHTLIFTING },
  swim: { session: ExerciseType.SWIMMING_POOL, segment: ExerciseSegmentType.SWIMMING_POOL },
  polo: { session: ExerciseType.WATER_POLO, segment: ExerciseSegmentType.OTHER_WORKOUT },
};

/** How much one set was, such as `10`, `45 s` or `400 m`, with its weight. */
function setText({ kg, reps, seconds, meters }: DoneSet, help: boolean): string {
  const amount = meters !== null ? `${meters} m` : (reps ?? `${seconds ?? 0} s`);
  // 0 kg is no weight, or one that we don't know
  if (kg <= 0) return `${amount}`;
  return `${amount} @ ${Math.round(kg * 100) / 100} kg${help ? " of help" : ""}`;
}

/** Such as `Squat 2×5 @ 80 kg, 1×5 @ 82.5 kg`. Without warmups, and `null` without other sets. */
function noteOf({ key, name, sets }: DoneExercise): string | null {
  const runs: { text: string; count: number }[] = [];
  for (const set of sets.filter(({ warmup }) => !warmup)) {
    const text = setText(set, isHelp(key));
    const last = runs.at(-1);
    if (last?.text === text) last.count += 1;
    else runs.push({ text, count: 1 });
  }
  if (runs.length === 0) return null;
  return `${name} ${runs.map(({ text, count }) => `${count}×${text}`).join(", ")}`;
}

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/services/healthconnect/exerciseWriteback.ts
// Copyright and license: see LICENSE. Changes: they take our workout, one segment type for each
// sport, no record for calories, and an end that is always after the start.

/** The UTC offset `timezone` has at `instant`, as Health Connect's { totalSeconds }. */
const zoneOffsetAt = (instant: Date, timezone: string): { totalSeconds: number } | undefined => {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(instant)
        .map((p) => [p.type, p.value]),
    );
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const seconds = Math.round((asUtc - instant.getTime()) / 60_000) * 60;
    return Number.isFinite(seconds) ? { totalSeconds: seconds } : undefined;
  } catch {
    return undefined;
  }
};

/** SparkyFitness knows by this beginning that a record is no new workout for it. */
const metadataFor = (workoutId: string, part: string, version: number) => ({
  clientRecordId: `sparky-exercise-${workoutId}-${part}-${version}`,
  clientRecordVersion: version,
  recordingMethod: RecordingMethod.RECORDING_METHOD_MANUAL_ENTRY,
});

/**
 * Segments for the session: one per timed set, clipped to the session and
 * never overlapping (Health Connect rejects the whole session otherwise).
 */
const segmentsFor = (sets: DoneSet[], start: Date, end: Date, segmentType: number) => {
  const timed = sets
    .flatMap(({ startedAt, completedAt, reps }) =>
      startedAt && completedAt
        ? [{ from: Date.parse(startedAt), to: Date.parse(completedAt), reps }]
        : [],
    )
    .sort((a, b) => a.from - b.from);
  const segments: {
    startTime: string;
    endTime: string;
    segmentType: number;
    repetitions: number;
  }[] = [];
  let lastEnd = start.getTime();
  for (const set of timed) {
    const s = Math.max(set.from, lastEnd);
    const e = Math.min(set.to, end.getTime());
    // also without a time that can be read, which would throw below
    if (!(e > s)) continue;
    segments.push({
      startTime: new Date(s).toISOString(),
      endTime: new Date(e).toISOString(),
      segmentType,
      repetitions: Math.max(0, Math.round(set.reps ?? 0)),
    });
    lastEnd = e;
  }
  return segments;
};

export function toHealthRecords(
  w: HealthWorkout,
  version: number,
  timezone: string,
): HealthRecords {
  const start = new Date(w.startedAt);
  const finish = new Date(w.finishedAt);
  // Health Connect takes no session that ends when it starts
  const end = finish > start ? finish : new Date(start.getTime() + 60_000);
  const window = {
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    startZoneOffset: zoneOffsetAt(start, timezone),
    endZoneOffset: zoneOffsetAt(end, timezone),
  };
  const type = TYPES[w.sport];
  const sets = w.exercises.flatMap((e) => e.sets);
  const notes = w.exercises.flatMap((e) => noteOf(e) ?? []).join("\n");
  const meters = Math.round(sets.reduce((sum, set) => sum + (set.meters ?? 0), 0));
  // The casts are for the offsets. The library's type also wants an id, which it never reads.
  return {
    session: {
      recordType: "ExerciseSession",
      ...window,
      exerciseType: w.sessionType ?? type.session,
      title: w.name || undefined,
      notes: notes || undefined,
      segments: segmentsFor(sets, start, end, type.segment),
      metadata: metadataFor(w.id, "session", version),
    } as unknown as HealthConnectRecord,
    distance:
      meters > 0
        ? ({
            recordType: "Distance",
            ...window,
            distance: { value: meters, unit: "meters" },
            metadata: metadataFor(w.id, "distance", version),
          } as unknown as HealthConnectRecord)
        : null,
  };
}

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/services/shared/exerciseWritebackPlan.ts
// Copyright and license: see LICENSE. Changes: none.

/** Fraction of `window` covered by `other` (0..1). */
export const overlapFraction = (
  window: { start: Date; end: Date },
  other: { start: Date; end: Date },
): number => {
  const length = window.end.getTime() - window.start.getTime();
  if (length <= 0) return 0;
  const overlap =
    Math.min(window.end.getTime(), other.end.getTime()) -
    Math.max(window.start.getTime(), other.start.getTime());
  return Math.max(0, overlap) / length;
};
