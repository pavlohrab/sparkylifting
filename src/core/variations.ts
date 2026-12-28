/**
 * Other versions of an exercise, and one step easier or harder.
 */
import ladders from "../catalog/ladders.json";
import { byId, CATALOG } from "../catalog/types";

/** Words for the equipment and the setup. Names that differ only in these are one family. */
const SETUP =
  /\b(single(?= leg press)|(low bar )?back(?= squat)|rope(?= triceps)|(chest|pec deck)(?= fly)|barbell|dumbbell|cable|machine|smith|kettlebell|band|ez bar|trap bar|bodyweight|weighted|assisted|seated(?! (alternating )?leg raise$)|standing(?! torso rotation)|lying|incline|decline|single arm|single leg(?! deadlift)|alternating|close grip|wide grip|reverse grip(?! (preacher |concentration )?curl)|neutral grip|pause|resistance|suspension|ring|stability ball|landmine|kneeling(?! squat))\b/g;

/** Names that the words above leave apart, though movement and main muscle are the same. */
const SAME: Record<string, string[]> = {
  squat: [
    "front squat",
    "goblet squat",
    "hack squat",
    "close stance hack squat",
    "sumo squat",
    "box squat",
    "front box squat",
    "zercher squat",
    "overhead squat",
    "narrow stance squat",
    "frankenstein squat",
    "jefferson squat",
    "belt squat",
    "pendulum squat",
    "bosu ball squat",
    "wall squat",
    "sandbag bear hug squat",
  ],
  deadlift: ["sumo deadlift", "deficit deadlift", "snatch grip deadlift"],
  "romanian deadlift": ["stiff leg deadlift"],
  row: [
    "bent over row",
    "pendlay row",
    "seal row",
    "t bar row",
    "gorilla row",
    "high row",
    "inverted row",
    "bent knee inverted row",
  ],
  "overhead press": [
    "shoulder press",
    "arnold press",
    "z press",
    "behind the neck press",
    "bradford press",
    "double overhead press",
  ],
  curl: [
    "biceps curl",
    "side biceps curl",
    "preacher curl",
    "bench preacher curl",
    "concentration curl",
    "leg resisted concentration curl",
    "spider curl",
    "drag curl",
    "bayesian curl",
    "high pulley curl",
    "overhead curl",
    "waiter curl",
  ],
  "hammer curl": ["hammer preacher curl", "hammer spider curl", "cross body hammer curl"],
  "reverse curl": [
    "reverse grip preacher curl",
    "reverse grip concentration curl",
    "reverse spider curl",
  ],
  "zottman curl": ["zottman preacher curl"],
  "triceps extension": [
    "overhead triceps extension",
    "behind the head triceps extension",
    "side triceps extension",
    "cross body triceps extension",
    "concentration triceps extension",
    "partner resisted overhead triceps extension",
  ],
  fly: ["high to low fly", "low to high fly", "floor fly"],
  "reverse fly": ["high reverse fly"],
  "leg press": ["wide stance leg press", "vertical leg press"],
  "push up": ["wall push up", "diamond push up"],
  "knee raise": ["hanging knee raise", "captain s chair knee raise"],
  superman: ["superman hold"],
};
const FAMILY_OF = new Map(
  Object.entries(SAME).flatMap(([key, names]) => names.map((name) => [name, key] as const)),
);

const family = (name: string): string => {
  const rest = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(SETUP, "")
    .replace(/\s+/g, " ")
    .trim();
  return FAMILY_OF.get(rest) ?? rest;
};

/** The ids of each family, the most common first, then the shorter name. */
const FAMILIES = new Map<string, string[]>();
const ORDERED = [...CATALOG].sort(
  (a, b) => b.rank - a.rank || a.name.length - b.name.length || (a.id < b.id ? -1 : 1),
);
for (const { id, name } of ORDERED) {
  const key = family(name);
  FAMILIES.set(key, [...(FAMILIES.get(key) ?? []), id]);
}

const FAMILY_BY_ID = new Map(
  [...FAMILIES].flatMap(([key, members]) => members.map((id) => [id, key] as const)),
);

/** The name of the family, the same for two versions of one exercise. */
export function familyOf(id: string): string | undefined {
  return FAMILY_BY_ID.get(id);
}

/** At most 12 other exercises of the same family, the most common first. */
export function variations(id: string): string[] {
  const exercise = byId(id);
  if (!exercise) return [];
  const members = FAMILIES.get(family(exercise.name)) ?? [];
  return members.filter((other) => other !== id).slice(0, 12);
}

/** The steps next to the exercise in its ladder. `ladders.json` goes from easy to hard. */
export function ladder(id: string): { easier?: string; harder?: string } {
  const steps = ladders.find((each) => each.includes(id));
  if (!steps) return {};
  const at = steps.indexOf(id);
  return { easier: steps[at - 1], harder: steps[at + 1] };
}
