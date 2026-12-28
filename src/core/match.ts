/**
 * Which exercise of SparkyFitness is which of ours. A wrong match would mix two exercises in
 * someone's history, so only the link, a list by hand and the same name with the same equipment
 * count.
 */
import { CATALOG, EQUIPMENT, byId } from "../catalog/types";
import type { CatalogExercise } from "../catalog/types";
import otherNames from "../catalog/otherNames.json";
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

/** Lower case, without hyphens, double spaces and plural s. Brackets are words of their own. */
const comparable = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[()]/g, " $& ")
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
  ["hex bar", "trap-bar"],
  ["trx", "suspension-trainer"],
  ["suspension", "suspension-trainer"],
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
 * What only holds the body says nothing about the load, so it is ignored. In a name it stays,
 * because a bench press without its bench would be any press.
 */
const holdsTheBody = (equipment: string): boolean =>
  /bench$|^pull up bar$|^dip station$/.test(equipment);

/** Every equipment word in a name. The longest goes first, so `smith machine` is no `machine`. */
const WORDS_IN_NAME = new RegExp(
  `(?:^| )(${[...EQUIPMENT_WORDS.keys()]
    .filter((word) => !holdsTheBody(word))
    .sort((a, b) => b.length - a.length)
    .join("|")})(?= |$)`,
  "g",
);

/** A name without its equipment words, and the load. `null` is a load that nobody said. */
type Parts = { name: string; load: string | null };

function partsOf(fullName: string, equipment: string[]): Parts {
  const whole = comparable(fullName);
  const inName: string[] = [];
  const rest = whole
    .replace(WORDS_IN_NAME, (_, word: string) => {
      inName.push(word);
      return "";
    })
    .replace(/\( \)/g, "")
    .replace(/ +/g, " ")
    .trim();
  // `Rowing Machine` is only equipment, and that is its name
  const said = [...equipment, ...(rest ? inName : [])];
  const items = said
    .map((item) => EQUIPMENT_WORDS.get(comparable(item)) ?? comparable(item))
    .filter((item) => item && !holdsTheBody(item));
  return { name: rest || whole, load: said.length ? [...new Set(items)].sort().join("+") : null };
}

const keyOf = ({ name, load }: Parts): string => `${name}|${load ?? ""}`;

type Index = Map<string, Set<CatalogExercise>>;

const BY_NAME: Index = new Map();
const BY_ALIAS: Index = new Map();
/** By name or alias, with whatever equipment. */
const BY_ANY: Index = new Map();
/** Ours without equipment, by the name as it stands. */
const WITHOUT_EQUIPMENT: Index = new Map();

function add(index: Index, key: string, exercise: CatalogExercise) {
  index.set(key, (index.get(key) ?? new Set()).add(exercise));
}

for (const exercise of CATALOG) {
  for (const name of [exercise.name, ...exercise.aliases]) {
    const parts = partsOf(name, exercise.equipment);
    add(name === exercise.name ? BY_NAME : BY_ALIAS, keyOf(parts), exercise);
    add(BY_ANY, parts.name, exercise);
  }
  if (!exercise.equipment.length) add(WITHOUT_EQUIPMENT, comparable(exercise.name), exercise);
}

/** Names of other apps that the rules don't find, by hand. */
const BY_HAND = new Map(
  Object.entries(otherNames).map(([name, id]) => [comparable(name), byId(id)]),
);

/** The one by hand, unless the server says other equipment than ours has. */
function byHand(s: ServerExercise): CatalogExercise | undefined {
  const ours = BY_HAND.get(comparable(s.name));
  if (!ours || !s.equipment.length) return ours;
  return partsOf("", s.equipment).load === partsOf("", ours.equipment).load ? ours : undefined;
}

const linkedTo = (s: ServerExercise): CatalogExercise | undefined =>
  s.source === OUR_SOURCE && s.source_id ? byId(s.source_id) : undefined;

/** The server's exercise, find ours. A name counts before an alias, and two of either are none. */
export function matchServer(s: ServerExercise): CatalogExercise | null {
  const known = linkedTo(s) ?? byHand(s);
  if (known) return known;
  const parts = partsOf(s.name, s.equipment);
  const key = keyOf(parts);
  const found =
    parts.load === null
      ? (WITHOUT_EQUIPMENT.get(comparable(s.name)) ?? BY_ANY.get(parts.name))
      : (BY_NAME.get(key) ?? BY_ALIAS.get(key));
  return found?.size === 1 ? [...found][0]! : null;
}

/** Whether it is an own exercise. `Squat` isn't `Bodyweight Squat`, as only one says its load. */
function isOwn(s: ServerExercise, own: OwnExercise): boolean {
  const [theirs, ours] = [partsOf(s.name, s.equipment), partsOf(own.name, own.equipment)];
  const sameLoad = theirs.load === ours.load || comparable(s.name) === comparable(own.name);
  return sameLoad && keyOf(theirs) === keyOf(ours);
}

/** Our exercise, find the server's. */
export function matchExercise(e: CatalogExercise | OwnExercise, server: ServerExercise[]): Match {
  const linked = server.find((s) => s.source === OUR_SOURCE && s.source_id === e.id);
  if (linked) return { kind: "linked", serverId: linked.id };

  const isSame =
    "metric" in e
      ? (s: ServerExercise) => !linkedTo(s) && isOwn(s, e)
      : (s: ServerExercise) => matchServer(s)?.id === e.id;
  const same = server.filter(isSame);
  // Hevy's and a person's own may both be there. The one with our name goes first
  const best = same.find((s) => hasNameOf(s, e)) ?? same[0];
  return best ? { kind: "exact", serverId: best.id } : { kind: "none" };
}

/** The same name word for word. What stands in brackets doesn't count. */
const hasNameOf = (s: ServerExercise, e: { name: string }): boolean =>
  comparable(s.name.replace(/\([^()]*\)/g, "")) === comparable(e.name);
