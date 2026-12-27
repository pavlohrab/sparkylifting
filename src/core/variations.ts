/**
 * Other versions of an exercise, and one step easier or harder.
 */
import ladders from "../catalog/ladders.json";
import { byId, CATALOG } from "../catalog/types";

/** Words for the equipment and the setup. Names that differ only in these are one family. */
const SETUP =
  /\b(single(?= leg press)|(low bar )?back(?= squat)|rope(?= triceps)|(chest|pec deck)(?= fly)|barbell|dumbbell|cable|machine|smith|kettlebell|band|ez bar|trap bar|bodyweight|weighted|assisted|seated|standing|lying|incline|decline|single arm|single leg|alternating|close grip|wide grip|reverse grip|neutral grip|pause|resistance|suspension|ring|stability ball|landmine|kneeling)\b/g;

const family = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(SETUP, "")
    .replace(/\s+/g, " ")
    .trim();

/** The ids of each family, the most common first, then the shorter name. */
const FAMILIES = new Map<string, string[]>();
const ORDERED = [...CATALOG].sort(
  (a, b) => b.rank - a.rank || a.name.length - b.name.length || (a.id < b.id ? -1 : 1),
);
for (const { id, name } of ORDERED) {
  const key = family(name);
  FAMILIES.set(key, [...(FAMILIES.get(key) ?? []), id]);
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
