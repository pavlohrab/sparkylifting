/**
 * The instructions that a person gives to an AI or a coach for a plan file, ported from our
 * prototype. The first part is about the person, who reads and changes it before it is copied.
 * It has no name, no server address and no date.
 */
import { byId, CATALOG } from "../catalog/types";
import type { Body, InjuryArea } from "./body";
import { areasOf, sidesOf } from "./bodyState";
import { PARTS, type SwimLevel } from "./poolParts";
import type { WorkoutRecord } from "./workoutTypes";

export type LastSet = { catalogId: string; kg: number; reps: number };

export type PlanGuideInput = {
  routines: string[];
  lastSets: LastSet[];
  level: SwimLevel | null;
  body: Body;
  mayThrow: boolean;
  goal: string;
  days: string;
  leaveOut: string;
};

/** The first working set of each catalog exercise in the newest workout that has it. */
export function lastSetsOf(workouts: WorkoutRecord[]): LastSet[] {
  const newest = [...workouts].sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt));
  const last = new Map<string, LastSet>();
  for (const { key, sets } of newest.flatMap(({ exercises }) => exercises)) {
    const set = sets.find(({ warmup }) => !warmup);
    if (!last.has(key) && byId(key) && set?.reps) {
      last.set(key, { catalogId: key, kg: set.kg, reps: set.reps });
    }
  }
  return [...last.values()];
}

const areaName = (area: InjuryArea) => (area === "other" ? "something else" : area);

export function aboutMe(me: PlanGuideInput): string {
  const { body } = me;
  const injuries = [...new Set(body.injuries.map(({ area }) => area))].map((area) => {
    const sides = sidesOf(body, area).join(" and ");
    return [sides, areaName(area)].filter(Boolean).join(" ");
  });
  const hurting = areasOf({ ...body, injuries: [] }).map(areaName);
  const sets = me.lastSets.map(
    ({ catalogId, kg, reps }) => `${catalogId} ${kg > 0 ? `${kg} kg × ` : ""}${reps}`,
  );
  return [
    `Routines now: ${me.routines.join(", ") || "none"}.`,
    `Last sets: ${sets.join("; ") || "none yet"}.`,
    me.level && `I can swim ${me.level} m without stopping.`,
    injuries.length > 0 && `Injury: ${injuries.join(", ")}.`,
    hurting.length > 0 && `Hurts now: ${hurting.join(", ")}.`,
    !me.mayThrow && "I may not throw yet.",
    `My goal: ${me.goal || "(write it here)"}`,
    `Days I can train: ${me.days || "(write them here)"}`,
    `What hurts or what I have to leave out: ${me.leaveOut || "(write it here)"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const sets = (set: object) => [1, 2].map((setNumber) => ({ setNumber, ...set }));

const EXAMPLE = {
  format: "sparkyfitness.workout-program",
  version: 1,
  exercises: [
    {
      key: "row",
      name: "Cable Seated Row",
      source: "sparkylifting",
      sourceId: "cable-seated-row",
    },
    { key: "egg", name: "Eggbeater hold", source: "sparkylifting", sourceId: "pool:egg" },
  ],
  presets: [
    {
      key: "gym-a",
      name: "Gym A",
      exercises: [
        {
          exercise: "row",
          progressionMode: "double_progression",
          repRangeMin: 8,
          repGoal: 12,
          incrementType: "weight",
          incrementValue: 2.5,
          sets: sets({ reps: 8, restTime: 120 }),
        },
      ],
    },
    {
      key: "pool-1",
      name: "Pool 1",
      exercises: [{ exercise: "egg", sets: sets({ duration: 15, restTime: 30 }) }],
    },
  ],
  plan: {
    name: "My plan",
    scheduleType: "weekly",
    sessions: [
      { dayOfWeek: 1, preset: "gym-a" },
      { dayOfWeek: 3, preset: "pool-1" },
    ],
  },
};

/** The fields of a set of the part, as the file names them. */
const fieldsOf = ({ usual }: (typeof PARTS)[keyof typeof PARTS]) =>
  [usual.meters && "distance", usual.seconds && "duration", usual.reps && "reps"]
    .filter(Boolean)
    .join(" and ");

export function planGuide(about: string): string {
  return `Make a training plan for me as one JSON file for SparkyLifting.

About me
${about}

Rules for the file
- Answer with the JSON only. It has the same shape as the example below.
- Every exercise is listed once in "exercises" with its own key. Routines ("presets") point to that key.
- "sourceId" comes from the lists below. Never invent one. Pool parts start with "pool:".
- A routine is for the gym or for the pool, never both.
- Gym sets need "reps" (the bottom of the range) and "restTime" in seconds. "repRangeMin" and "repGoal" are the bottom and the top of the range. "incrementValue" is the weight step in kg.
- Leave "incrementValue" out when no weight is added.
- Leave "weight" out. The app asks for it.
- Exercises that you hold use "duration" in seconds in place of reps.
- Pool sets use "distance" in km (25 m is 0.025), "duration" in seconds or "reps", as listed. Every set of a part is the same.
- In "sessions", dayOfWeek 0 is Sunday and 1 is Monday. For a plan without fixed days use "scheduleType": "sequential" and "sessionIndex" from 1.
- Leave a day between two hard days for the same muscles.

Example
${JSON.stringify(EXAMPLE)}

Pool parts
${Object.values(PARTS)
  .map((part) => `pool:${part.id} (${part.name}, ${fieldsOf(part)})`)
  .join("\n")}

Gym exercises
${CATALOG.map(({ id }) => id).join(", ")}`;
}
