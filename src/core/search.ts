/**
 * Finds exercises while a person types. One query goes through these steps:
 * split the words, write out the short forms, keep what passes the filters,
 * score each word against the index. When nothing fits, the last word may be an unfinished
 * short form, then one typing mistake is allowed, and last the words may say what kind of
 * exercise it is. The full name of a kind, like `compound`, also adds the rest of that kind.
 */
import { CATALOG } from "../catalog/types";
import type { CatalogExercise, Mechanic, Muscle, Pattern } from "../catalog/types";
import { biomech } from "./biomech";
import type { OwnExercise } from "./routineTypes";
import type { Biomech, Force, JointAction, Plane, Position } from "./biomech";

export type EquipmentGroup =
  | "barbell"
  | "dumbbell"
  | "cable"
  | "machine"
  | "kettlebell"
  | "band"
  | "bodyweight"
  | "station"
  | "other";

export type Filters = {
  q: string;
  muscles: Muscle[];
  without: Muscle[];
  includeHelping: boolean;
  joints: JointAction[];
  plane: Plane | null;
  force: Force | null;
  position: Position | null;
  equipment: EquipmentGroup[];
  patterns: Pattern[];
  mechanic: Mechanic | null;
  sides: "both" | "one" | null;
};

// Words

/** Lower case words without signs, so `Pull-Up` reads `pull up`. */
const fold = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * These keep their s. Without it `traps` would find the trap bar, `lats` every lateral raise
 * and `arms` every single-arm row.
 */
const NOT_PLURAL = ["abs", "arms", "biceps", "lats", "traps", "triceps"];

/** Takes off a plural s. */
function stem(word: string): string {
  if (word === "ups") return "up";
  const plural = word.length > 3 && /[^s]s$/.test(word) && !NOT_PLURAL.includes(word);
  return plural ? word.slice(0, -1) : word;
}

const words = (text: string): string[] => fold(text).split(" ").map(stem);

/** What a person types, and what the catalog calls it. An empty text means nothing to look for. */
const SHORT_FORMS = new Map(
  Object.entries({
    ab: "abs",
    bb: "barbell",
    bicep: "biceps",
    bss: "bulgarian split squat",
    bw: "bodyweight",
    carries: "carry",
    cgbp: "close grip bench press",
    chinup: "chin up",
    chinups: "chin up",
    day: "",
    db: "dumbbell",
    dbs: "dumbbell",
    delts: "delt",
    facepulls: "face pull",
    flies: "fly",
    glute: "glutes",
    hammies: "hamstrings",
    hammy: "hamstrings",
    hams: "hamstrings",
    hamstring: "hamstrings",
    kb: "kettlebell",
    military: "overhead",
    ohp: "overhead press",
    pec: "chest",
    pecs: "chest",
    pressup: "push up",
    pressups: "push up",
    pulldowns: "pulldown",
    pullup: "pull up",
    pullups: "pull up",
    pushup: "push up",
    pushups: "push up",
    quad: "quads",
    rdl: "romanian deadlift",
    rdls: "romanian deadlift",
    situp: "sit up",
    situps: "sit up",
    skullcrusher: "lying triceps extension",
    skullcrushers: "lying triceps extension",
    sldl: "stiff leg deadlift",
    stepup: "step up",
    the: "",
    tricep: "triceps",
    with: "",
  }),
);

type Query = {
  /** Each word that must be found, with the short forms written out. */
  words: string[];
  /** The typed words without spaces, so `dead lift` finds `deadlift`. */
  joined: string;
};

function readQuery(q: string): Query {
  const typed = fold(q)
    .replace(/\bpress ups?\b/g, "push up")
    .split(" ")
    .filter(Boolean);
  const written = typed
    .flatMap((word) => (SHORT_FORMS.get(word) ?? word).split(" "))
    .filter(Boolean);
  return {
    joined: typed.map(stem).join(""),
    // Someone who types only `day` looks for that word, not for every exercise
    words: (written.length ? written : typed).map(stem),
  };
}

/** Finishes the last word when it is the start of a short form, so `skullcr` reads `skullcrusher`. */
function finishShortForm(q: string): string | null {
  const typed = fold(q).split(" ");
  const last = typed.pop();
  const whole = last && [...SHORT_FORMS.keys()].find((short) => short.startsWith(last));
  return whole ? [...typed, whole].join(" ") : null;
}

// The index

/** Muscles that a person also types in another way than the id reads. */
const MUSCLE_NAMES: Partial<Record<Muscle, string>> = {
  "front-delts": "front delts deltoid",
  "side-delts": "side delts deltoid",
  "rear-delts": "rear delts deltoid",
  traps: "traps trapezius",
  abs: "abs abdominals stomach",
  quads: "quads quadriceps",
  calves: "calves calf",
  serratus: "serratus anterior",
  abductors: "hip abductors",
  adductors: "hip adductors",
};

const REGIONS: Partial<Record<Muscle, string>> = {
  lats: "back",
  "upper-back": "back",
  traps: "back",
  "lower-back": "back",
  "front-delts": "shoulders",
  "side-delts": "shoulders",
  "rear-delts": "shoulders",
  quads: "legs",
  hamstrings: "legs",
  calves: "legs",
  glutes: "legs",
  abs: "core",
  obliques: "core",
  biceps: "arms",
  triceps: "arms",
  forearms: "arms",
};

/** Equipment whose name a person would not type as the id reads. `cable machine` would find `machine`. */
const EQUIPMENT_NAMES: Record<string, string> = {
  "cable-machine": "cable",
  "resistance-band": "bands",
};

type Entry = {
  exercise: CatalogExercise;
  /** Only the body filters need it and it is slow to make, so `bodyOf` makes it when one is set. */
  body: Biomech | null;
  name: string[];
  joinedName: string;
  /** The name as typed without spaces. Only its last s is off, so `Toes to Bar` keeps the first. */
  flatName: string;
  aliases: string[];
  muscles: string[];
  equipment: string[];
  /** The movement and the mechanic, like `hinge compound`. */
  kind: string[];
  /** Each of the two in one piece, as `Query.joined` has it: `trunkrotation`. */
  kindNames: string[];
  /** Where the name stands among all names. */
  place: number;
};

function entryOf(exercise: CatalogExercise): Entry {
  const muscles = exercise.primary.map(
    (muscle) => `${MUSCLE_NAMES[muscle] ?? muscle} ${REGIONS[muscle] ?? ""}`,
  );
  const name = words(exercise.name);
  const equipment = exercise.equipment.map((item) => EQUIPMENT_NAMES[item] ?? item);
  return {
    exercise,
    body: null,
    name,
    joinedName: name.join(""),
    flatName: stem(fold(exercise.name).replaceAll(" ", "")),
    aliases: words(exercise.aliases.join(" ")),
    muscles: words(muscles.join(" ")),
    equipment: words(equipment.length ? equipment.join(" ") : "bodyweight"),
    kind: words([exercise.pattern, exercise.mechanic].join(" ")),
    kindNames: [exercise.pattern, exercise.mechanic].map((kind) => words(kind ?? "").join("")),
    place: 0,
  };
}

/** Sorts names as `localeCompare` does, which on Android is far too slow for the whole catalog. */
const sortKey = (name: string): string => name.toLowerCase();

function makeIndex(): Entry[] {
  const keyed = CATALOG.map((exercise) => ({ key: sortKey(exercise.name), exercise }));
  keyed.sort((a, b) => (a.key < b.key ? -1 : Number(a.key > b.key)));
  return keyed
    .map(({ exercise }, place) => ({ ...entryOf(exercise), place }))
    .sort((a, b) => b.exercise.rank - a.exercise.rank || a.place - b.place);
}

let madeIndex: Entry[] | null = null;

/**
 * Made once, at the first search or before it by `prepareSearch`. It stands in the order of the
 * whole list, the most common first, so a search without a word has nothing to sort.
 */
const index = (): Entry[] => (madeIndex ??= makeIndex());

const bodyOf = (entry: Entry): Biomech => (entry.body ??= biomech(entry.exercise.id));

/** Call it when the search screen opens, so the first letter doesn't wait for the index. */
export function prepareSearch(): void {
  index();
}

// Filters

const EQUIPMENT_OF: Record<
  Exclude<EquipmentGroup, "bodyweight" | "station" | "other">,
  string[]
> = {
  barbell: ["barbell", "ez-bar", "trap-bar"],
  dumbbell: ["dumbbell"],
  cable: ["cable-machine"],
  machine: ["machine", "smith-machine"],
  kettlebell: ["kettlebell"],
  band: ["resistance-band"],
};

export const BENCHES = ["bench", "adjustable-bench"];

/** Things that you use as they are, without choosing a load. */
const STATION = [
  ...BENCHES,
  "pull-up-bar",
  "dip-station",
  "box",
  "gymnastic-rings",
  "ab-wheel",
  "stability-ball",
  "hyperextension-bench",
  "suspension-trainer",
];

/** Every group but `other`, which takes what is left. */
const NAMED_GROUPS = [...Object.keys(EQUIPMENT_OF), "bodyweight", "station"] as EquipmentGroup[];

/** Whether the exercise belongs to the group of equipment. */
export function inEquipmentGroup(exercise: CatalogExercise, group: EquipmentGroup): boolean {
  const { equipment } = exercise;
  switch (group) {
    case "bodyweight":
      return equipment.every((item) => BENCHES.includes(item));
    case "station":
      return equipment.length > 0 && equipment.every((item) => STATION.includes(item));
    case "other":
      return !NAMED_GROUPS.some((named) => inEquipmentGroup(exercise, named));
    default:
      return equipment.some((item) => EQUIPMENT_OF[group].includes(item));
  }
}

/** An empty list or `null` lets everything through. */
function passes(entry: Entry, f: Filters): boolean {
  const { exercise } = entry;
  const { primary, secondary, pattern, mechanic, laterality } = exercise;
  const wanted = (muscle: Muscle) =>
    primary.includes(muscle) || (f.includeHelping && secondary.includes(muscle));
  const loaded = (muscle: Muscle) => primary.includes(muscle) || secondary.includes(muscle);
  return (
    (!f.muscles.length || f.muscles.some(wanted)) &&
    !f.without.some(loaded) &&
    (!f.equipment.length || f.equipment.some((group) => inEquipmentGroup(exercise, group))) &&
    (!f.patterns.length || (pattern !== null && f.patterns.includes(pattern))) &&
    (!f.joints.length || f.joints.some((joint) => bodyOf(entry).joints.includes(joint))) &&
    (!f.plane || bodyOf(entry).plane === f.plane) &&
    (!f.force || bodyOf(entry).force === f.force) &&
    (!f.position || bodyOf(entry).position === f.position) &&
    (!f.mechanic || mechanic === f.mechanic) &&
    (!f.sides || (f.sides === "both") === (laterality === "bilateral"))
  );
}

/**
 * A pull or a press names two movements of the upper arm, the leading one first. `true` when the
 * joint filter finds the exercise only by the other one, so a push-up stands after a front raise.
 */
function onlyFollows(entry: Entry, f: Filters): boolean {
  if (!f.joints.length) return false;
  const { joints } = bodyOf(entry);
  return f.joints.every(
    (joint) => !joints.includes(joint) || (UPPER_ARM.test(joint) && joints.indexOf(joint) > 0),
  );
}

const UPPER_ARM = /^Shoulder (?!blades)/;

// Typing mistakes

type Mistake = "wrong" | "missing" | "extra" | "swapped";

/** The one mistake that makes `typed` out of `word`, or `null` when it takes more than one. */
function mistakeIn(typed: string, word: string): Mistake | null {
  if (Math.abs(typed.length - word.length) > 1) return null;
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  if (typed.length > word.length) return typed.slice(i + 1) === word.slice(i) ? "extra" : null;
  if (typed.length < word.length) return typed.slice(i) === word.slice(i + 1) ? "missing" : null;
  if (typed.slice(i + 1) === word.slice(i + 1)) return "wrong";
  const swapped =
    typed[i] === word[i + 1] &&
    typed[i + 1] === word[i] &&
    typed.slice(i + 2) === word.slice(i + 2);
  return swapped ? "swapped" : null;
}

/** The shorter a word, the more other words are one letter away, so fewer mistakes count. */
function oneMistake(typed: string, word: string): boolean {
  // `stem` may have taken the s of a word that was typed wrong, so it is tried with it too
  const mistake = mistakeIn(typed, word) ?? mistakeIn(`${typed}s`, word);
  if (!mistake || typed.length > 4) return mistake !== null;
  if (typed.length === 3) return mistake === "swapped";
  return mistake === "swapped" || mistake === "missing" || typed[0] === word[0];
}

// Score

const NAME_WORD = 30;
/**
 * What a word is worth in each place, and what it is worth there with a mistake. Only words of
 * `guessFrom` letters or more are tried with one: aliases have many short words that nobody
 * looks for, and `food` is not the `foot` of a rear foot elevated split squat.
 */
const PLACES = [
  { of: (entry: Entry) => entry.name, found: NAME_WORD, mistake: 16, guessFrom: 3 },
  { of: (entry: Entry) => entry.aliases, found: 22, mistake: 10, guessFrom: 5 },
  { of: (entry: Entry) => entry.muscles, found: 20, mistake: 9, guessFrom: 3 },
  { of: (entry: Entry) => entry.equipment, found: 18, mistake: 0, guessFrom: Infinity },
];
/** `startFrom` is the fewest letters that find a word by its start. */
type Places = ((typeof PLACES)[number] & { startFrom?: number })[];
/** Tried only when nothing else fits. No name has `compound`, and few people type it. */
const WITH_KIND: Places = [
  ...PLACES,
  // A few letters would find too much: `tru` is the start of `trunk`
  { of: (entry) => entry.kind, found: 20, mistake: 0, guessFrom: Infinity, startFrom: 5 },
];
/** The start of a word counts for less than the whole word. */
const START_SHARE = 0.8;
/** The least for a name that holds everything typed, spaces aside. Only from this length on. */
const WHOLE_QUERY = { minLength: 5, score: 60 };
/** For the full name. More than the highest rank, so no other exercise comes before it. */
const FULL_NAME_BONUS = 50;
/** For each word of the name that nobody asked for, so the plain exercise comes first. */
const EXTRA_WORD_COST = 2.5;

/** The best score of one typed word, or 0 when the entry doesn't have it. */
function wordScore(word: string, entry: Entry, allowMistake: boolean, places: Places): number {
  let best = 0;
  for (const { of, found, mistake, guessFrom, startFrom = 1 } of places) {
    const guess = allowMistake && word.length >= guessFrom;
    for (const other of of(entry)) {
      if (other === word) best = Math.max(best, found);
      else if (word.length >= startFrom && other.startsWith(word))
        best = Math.max(best, found * START_SHARE);
      else if (guess && mistake > best && oneMistake(word, other)) best = mistake;
    }
  }
  return best;
}

/** `null` when a word is not found, so every word must fit. */
function scoreOf(entry: Entry, query: Query, allowMistake: boolean, places: Places): number | null {
  const { rank } = entry.exercise;
  const extraCost = Math.max(0, entry.name.length - query.words.length) * EXTRA_WORD_COST;
  const base = rank - extraCost;
  const isFullName = query.joined === entry.joinedName || query.joined === entry.flatName;
  const isPart =
    query.joined.length >= WHOLE_QUERY.minLength &&
    (entry.joinedName.includes(query.joined) || entry.flatName.includes(query.joined));
  if (isFullName || isPart) {
    // Never less than its words apart would get
    const whole = Math.max(WHOLE_QUERY.score, query.words.length * NAME_WORD);
    return base + whole + (isFullName ? FULL_NAME_BONUS : 0);
  }
  let sum = base;
  for (const word of query.words) {
    const points = wordScore(word, entry, allowMistake, places);
    if (!points) return null;
    sum += points;
  }
  return sum;
}

function ranked(
  entries: Entry[],
  query: Query,
  allowMistake = false,
  places = PLACES,
): CatalogExercise[] {
  const hits: { entry: Entry; score: number }[] = [];
  for (const entry of entries) {
    const score = scoreOf(entry, query, allowMistake, places);
    if (score !== null) hits.push({ entry, score });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.entry.place - b.entry.place)
    .map(({ entry }) => entry.exercise);
}

/** Without a word they keep the order of the index, those that lead with the movement first. */
function inOrder(entries: Entry[], f: Filters): CatalogExercise[] {
  const first = entries.filter((entry) => !onlyFollows(entry, f));
  const last = entries.filter((entry) => onlyFollows(entry, f));
  return [...first, ...last].map(({ exercise }) => exercise);
}

/** The exercises that pass the filters and have every word of `q`, best first. */
export function search(f: Filters): CatalogExercise[] {
  const query = readQuery(f.q);
  const entries = index().filter((entry) => passes(entry, f));
  // Typed words say more about what is wanted than the order of the movements does
  if (!query.words.length) return inOrder(entries, f);
  const exact = ranked(entries, query);
  const ofKind = entries.filter((entry) => entry.kindNames.includes(query.joined));
  if (ofKind.length) {
    // After what the names found, so the first result stays
    const found = new Set(exact);
    const rest = ofKind.filter((entry) => !found.has(entry.exercise));
    return [...exact, ...ranked(rest, query, false, WITH_KIND)];
  }
  if (exact.length) return exact;
  const finished = finishShortForm(f.q);
  const short = finished ? ranked(entries, readQuery(finished)) : [];
  if (short.length) return short;
  const guessed = ranked(entries, query, true);
  return guessed.length ? guessed : ranked(entries, query, false, WITH_KIND);
}

/** An own exercise in the form of the catalog, for the filters and the rows of the list. */
export function asCatalog({ id, name, muscles, equipment, metric }: OwnExercise): CatalogExercise {
  return {
    id,
    name,
    aliases: [],
    equipment,
    primary: muscles?.main ?? [],
    secondary: muscles?.helping ?? [],
    pattern: null,
    mechanic: null,
    laterality: null,
    category: "strength",
    metrics: [metric],
    steps: [],
    tips: [],
    rank: 0,
  };
}

/** Those of `own`, from `asCatalog`, that pass the filters and have `q` in the name. */
export function searchOwn(own: CatalogExercise[], f: Filters): CatalogExercise[] {
  const q = f.q.trim().toLowerCase();
  return own.filter(
    (exercise) => exercise.name.toLowerCase().includes(q) && passes(entryOf(exercise), f),
  );
}
