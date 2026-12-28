/**
 * What the app knows about your body, and the names of its parts. Each soreness, pain and injury
 * is one entry with a start and an end. Nothing changes an entry, except to close it or to correct
 * the side or `cleared` of an injury.
 */
import { MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";
import type { Sport } from "./poolTypes";

/** `chest`, `abs` and `lats` only come from marks. */
export type InjuryArea =
  | "shoulder"
  | "arm"
  | "back"
  | "hip"
  | "knee"
  | "ankle"
  | "head"
  | "other"
  | "chest"
  | "abs"
  | "lats";
export type Side = "left" | "right";

/** `day` is in the time zone of the phone, such as `2026-12-27`. `at` is an ISO time, for the order. */
export type Moment = { day: string; at: string };

/** With `to: null` it still lasts. */
export type Mark = {
  id: string;
  muscle: Muscle;
  kind: "sore" | "hurt";
  from: Moment;
  to: Moment | null;
};

/** `cleared` is what a doctor or physiotherapist said about training. With `to: null` it still lasts. */
export type Injury = {
  id: string;
  area: InjuryArea;
  side: Side | null;
  cleared: "yes" | "slowly" | null;
  from: Moment;
  to: Moment | null;
};

/**
 * The throws of a swim. `step` is the one of the five throwing steps, or null for throws outside
 * them. `hurt` and `hard` are about the whole swim.
 */
export type Throws = { step: 1 | 2 | 3 | 4 | 5 | null; hurt: boolean; hard: boolean };

export type Body = {
  /** Only the open ones. */
  marks: Mark[];
  /** Only the open ones. The left and the right of an area are two injuries. */
  injuries: Injury[];
  /** The closed ones. */
  over: (Mark | Injury)[];
  /** Muscles that aren't rested yet. `from` is the name of the workout. */
  tired: Partial<Record<Muscle, { daysLeft: 1 | 2 | 3; from: string }>>;
  /**
   * For each exercise and pool part, the `startedAt` of the last workout that has a working set of
   * it. This and the next two leave out workouts from before the last days and before everything
   * in `over`.
   */
  trained: Record<string, string>;
  /** The same for each main muscle. */
  trainedMuscles: Partial<Record<Muscle, string>>;
  /** The finished workouts, swims too, the oldest first. `good`: complete, without pain and not too hard. */
  workouts: {
    startedAt: string;
    finishedAt: string;
    day: string;
    sport: Sport;
    good: boolean;
    throws: Throws | null;
  }[];
};

export const NO_BODY: Body = {
  marks: [],
  injuries: [],
  over: [],
  tired: {},
  trained: {},
  trainedMuscles: {},
  workouts: [],
};

/** The muscles that an injury of the area takes along. */
const MUSCLES_OF: Record<InjuryArea, Muscle[]> = {
  shoulder: ["front-delts", "side-delts", "rear-delts", "rotator-cuff"],
  arm: ["biceps", "triceps", "forearms"],
  back: ["lower-back", "upper-back"],
  hip: ["glutes", "adductors"],
  knee: ["quads", "hamstrings"],
  ankle: ["calves"],
  chest: ["chest"],
  abs: ["abs"],
  lats: ["lats"],
  head: [],
  other: [],
};

/** The muscles that a text calls by one name. The others go by their own. */
const PARTS: Record<string, Muscle[]> = {
  shoulders: ["front-delts", "side-delts", "rear-delts", "rotator-cuff"],
  chest: ["chest", "serratus"],
  back: ["lats", "upper-back", "lower-back", "traps"],
  arms: ["biceps", "triceps", "forearms"],
  legs: ["quads", "hamstrings", "glutes", "calves", "adductors", "abductors"],
  abs: ["abs", "obliques"],
};

export function isArea(value: unknown): value is InjuryArea {
  return typeof value === "string" && Object.hasOwn(MUSCLES_OF, value);
}

export function musclesOf(area: InjuryArea): Muscle[] {
  return MUSCLES_OF[area];
}

/** What a text calls the muscle, such as "shoulders". */
export function partOf(muscle: Muscle): string {
  const part = Object.entries(PARTS).find(([, muscles]) => muscles.includes(muscle));
  return part?.[0] ?? MUSCLE_NAME[muscle].toLowerCase();
}

export function momentOf(date: Date): Moment {
  const two = (part: number) => String(part).padStart(2, "0");
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return { day, at: date.toISOString() };
}

const DAY_MS = 86_400_000;

/** How many days `to` is after `from`. Both are read as UTC, where every day has 24 hours. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** The day that is `days` before `day`. */
export function dayBefore(day: string, days: number): string {
  return new Date(Date.parse(day) - days * DAY_MS).toISOString().slice(0, 10);
}

/** The row about asking for injuries: "ask" once a pull brought the first workouts, then "no". */
export const INJURY_QUESTION = { kind: "setting", id: "injury-question" } as const;

/**
 * Injuries and marks stay on the phone where they were added, so a phone that got its workouts
 * from the server is asked. `entries`: all marks and injuries, also those that are over.
 */
export const asksInjuries = (asked: unknown, entries: number): boolean =>
  asked === "ask" && entries === 0;
