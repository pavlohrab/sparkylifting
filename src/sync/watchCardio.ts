/**
 * A walk or a ride that a watch or the website put into SparkyFitness, as a cardio record. How hard
 * it was isn't known, so it counts as easy.
 */
import type { Machine } from "../cardio/core/types";
import type { Record_ } from "../cardio/services/types";
import { zoneOffsetAt } from "../services/healthRecords";
import type { ExerciseSessionResponse } from "./serverTypes";

const EASY = 2;
/** The first that fits. */
const KINDS: [RegExp, Machine][] = [
  [/\bstair/, "climb"],
  [/\belliptical/, "ellip"],
  [/\b(row|rowing)\b/, "row"],
  [/\b(bike|biking|cycling|bicycling)\b/, "bike"],
  [/\b(run|running|jog|jogging)\b/, "run"],
  [/\b(walk|walking)\b/, "tread"],
];

type Theirs = {
  entry_time?: string | null;
  /** The zone of `entry_time`, when the server knows it. */
  record_timezone?: string | null;
  distance?: number | null;
  exercise_snapshot?: { name?: string } | null;
};

const nameOf = (s: ExerciseSessionResponse) =>
  s.name ?? (s as Theirs).exercise_snapshot?.name ?? "Cardio";

/**
 * Done by `today`: a plan of the website makes entries for days to come. And not the day's total of a
 * watch, which SparkyFitness keeps as an exercise too.
 */
export const isWorkoutOfWatch = (s: ExerciseSessionResponse, today: string): boolean =>
  s.type === "individual" &&
  !!s.entry_date &&
  s.entry_date.slice(0, 10) <= today &&
  s.duration_minutes > 0 &&
  nameOf(s) !== "Active Calories";

/** The moment of a wall clock in `zone`, and without a usable one, in the phone's. */
function moment(date: string, time: string, zone: string | null | undefined): Date {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const offset = zone ? zoneOffsetAt(new Date(wall), zone) : undefined;
  if (!zone || !offset) return new Date(`${date}T${time}:00`);
  // Asked again at the moment itself, for a day on which the clocks change
  const near = new Date(wall - offset.totalSeconds * 1000);
  return new Date(wall - (zoneOffsetAt(near, zone) ?? offset).totalSeconds * 1000);
}

export function watchRecord(s: ExerciseSessionResponse & { type: "individual" }): Record_ {
  const { entry_time: time, record_timezone: zone, distance } = s as Theirs;
  const date = s.entry_date!.slice(0, 10);
  const timed = /^\d\d:\d\d/.test(time ?? "");
  const start = moment(date, timed ? time!.slice(0, 5) : "12:00", timed ? zone : null);
  const done = Math.round(s.duration_minutes * 60);
  const km = s.sets.reduce((sum, set) => sum + (set.distance ?? 0), 0) || distance || 0;
  const name = nameOf(s);
  const words = name.toLowerCase().replace(/[^a-z]+/g, " ");
  // Arms or wheels, which our kinds would count for the legs
  const isOther = /\b(hand|wheelchair)\b/.test(words);
  const machine = isOther ? undefined : KINDS.find(([pattern]) => pattern.test(words))?.[1];
  const saved = {
    ...{ uid: s.id, id: "watch", name, date, done },
    ...{ day: Date.parse(`${date}T00:00:00Z`) / 86_400_000, watch: true as const },
    startedAt: start.toISOString(),
    finishedAt: new Date(start.getTime() + done * 1000).toISOString(),
    ...(km > 0 && { km: Math.round(km * 100) / 100 }),
    ...(!timed && { untimed: true as const }),
  };
  if (!machine) return { ...saved, kind: "timer", sec: done, effort: EASY };
  const steps = [{ sec: done, effort: EASY, run: machine === "run" }];
  return { ...saved, machine, hill: false, planned: done, steps, all: steps };
}
