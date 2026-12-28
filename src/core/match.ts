/**
 * Which exercise of SparkyFitness is which of ours. A wrong match would mix two exercises in
 * someone's history, so only the link and the same name with the same equipment count.
 */
import { CATALOG, EQUIPMENT, byId } from "../catalog/types";
import type { CatalogExercise } from "../catalog/types";
import type { OwnExercise } from "./routineTypes";

/** What we read of an exercise of SparkyFitness. */
export type ServerExercise = {
  id: string;
  name: string;
  source: string;
  source_id: string | null;
  category: string | null;
  modality: string | null;
  health_activity_type: string | null;
  equipment: string[];
  primary_muscles: string[];
  secondary_muscles: string[];
  instructions: string[];
};
export type Match = { kind: "linked" | "exact"; serverId: string } | { kind: "none" };

/** The `source` of the exercises that we made on a server. */
const OUR_SOURCE = "sparkylifting";

/** Lower case, without hyphens, double spaces and plural s. */
const comparable = (text: string): string =>
  text
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => (word.length > 2 && /[^s]s$/.test(word) ? word.slice(0, -1) : word))
    .join(" ");

/** Other words for our equipment, here and on a server. An empty text is no equipment. */
const OTHER_WORDS: [word: string, equipment: string][] = [
  ["cable", "cable-machine"],
  ["band", "resistance-band"],
  ["plate", "weight-plate"],
  ["exercise ball", "stability-ball"],
  ["swiss ball", "stability-ball"],
  ["foam roll", "foam-roller"],
  ["e-z curl bar", "ez-bar"],
  ["ez curl bar", "ez-bar"],
  ["bodyweight", ""],
  ["body weight", ""],
  ["body only", ""],
];

const EQUIPMENT_WORDS = new Map(
  [...EQUIPMENT.map((id): [string, string] => [id, id]), ...OTHER_WORDS].map(([word, id]) => [
    comparable(word),
    comparable(id),
  ]),
);

/**
 * A bench says nothing about the load. Other apps leave it out, and so does SparkyFitness
 * when it compares equipment.
 */
const isBench = (equipment: string): boolean => equipment.endsWith("bench");

/** The name and the equipment, as one text that two equal exercises share. */
function keyOf(name: string, equipment: string[]): string {
  const all = [...equipment];
  // `(Barbell)` moves from the name to the equipment. Other brackets stay part of the name
  const rest = name.replace(/\(([^()]*)\)/g, (bracket, word) => {
    const known = EQUIPMENT_WORDS.get(comparable(word));
    if (known === undefined || isBench(known)) return bracket;
    all.push(word);
    return " ";
  });
  const items = all
    .map((item) => EQUIPMENT_WORDS.get(comparable(item)) ?? comparable(item))
    .filter((item) => item && !isBench(item));
  return [comparable(rest), ...[...new Set(items)].sort()].join("|");
}

function indexBy(namesOf: (exercise: CatalogExercise) => string[]) {
  const index = new Map<string, Set<CatalogExercise>>();
  for (const exercise of CATALOG) {
    for (const name of namesOf(exercise)) {
      const key = keyOf(name, exercise.equipment);
      index.set(key, (index.get(key) ?? new Set()).add(exercise));
    }
  }
  return index;
}

const BY_NAME = indexBy((exercise) => [exercise.name]);
const BY_ALIAS = indexBy((exercise) => exercise.aliases);

const linkedTo = (s: ServerExercise): CatalogExercise | undefined =>
  s.source === OUR_SOURCE && s.source_id ? byId(s.source_id) : undefined;

/** The server's exercise, find ours. A name counts before an alias, and two of either are none. */
export function matchServer(s: ServerExercise): CatalogExercise | null {
  const linked = linkedTo(s);
  if (linked) return linked;
  const key = keyOf(s.name, s.equipment);
  const found = [...(BY_NAME.get(key) ?? BY_ALIAS.get(key) ?? [])];
  return found.length === 1 ? found[0]! : null;
}

/** Our exercise, find the server's. */
export function matchExercise(e: CatalogExercise | OwnExercise, server: ServerExercise[]): Match {
  const linked = server.find((s) => s.source === OUR_SOURCE && s.source_id === e.id);
  if (linked) return { kind: "linked", serverId: linked.id };

  const key = keyOf(e.name, e.equipment);
  const isSame =
    "metric" in e
      ? (s: ServerExercise) => !linkedTo(s) && keyOf(s.name, s.equipment) === key
      : (s: ServerExercise) => matchServer(s)?.id === e.id;
  const same = server.filter(isSame);
  // Hevy's and a person's own may both be there. The one with our name goes first
  const best = same.find((s) => keyOf(s.name, s.equipment) === key) ?? same[0];
  return best ? { kind: "exact", serverId: best.id } : { kind: "none" };
}
