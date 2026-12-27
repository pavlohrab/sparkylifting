/**
 * Finds exercises while a person types. One query goes through these steps:
 * split the words, write out the short forms, keep what passes the filters,
 * score each word against the index, and only when nothing fits, allow one typing mistake.
 */
import { CATALOG } from "../catalog/types";
import type { CatalogExercise, Mechanic, Muscle, Pattern } from "../catalog/types";
import { biomech } from "./biomech";
import type { Biomech, Force, JointAction, Plane, Position } from "./biomech";

export type EquipmentGroup =
  "barbell" | "dumbbell" | "cable" | "machine" | "kettlebell" | "band" | "bodyweight" | "station";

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

/** Takes off a plural s. The muscle names that end in s keep it. */
function stem(word: string): string {
  if (word === "ups") return "up";
  const plural = word.length > 3 && /[^s]s$/.test(word) && !/(biceps|triceps|abs)$/.test(word);
  return plural ? word.slice(0, -1) : word;
}

const words = (text: string): string[] => fold(text).split(" ").map(stem);

/** What a person types, and what the catalog calls it. */
const SHORT_FORMS = new Map(
  Object.entries({
    ab: "abs",
    bb: "barbell",
    bicep: "biceps",
    bss: "bulgarian split squat",
    bw: "bodyweight",
    cgbp: "close grip bench press",
    chinup: "chin up",
    chinups: "chin up",
    db: "dumbbell",
    dbs: "dumbbell",
    delts: "delt",
    ez: "ez bar",
    facepulls: "face pull",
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
    tricep: "triceps",
  }),
);

type Query = {
  /** Each word that must be found, with the short forms written out. */
  words: string[];
  /** The typed words without spaces, so `dead lift` finds `deadlift`. */
  joined: string;
};

function readQuery(q: string): Query {
  const typed = fold(q).replace(/\bpress ups?\b/g, "push up");
  return {
    joined: typed.split(" ").map(stem).join(""),
    words: typed
      .split(" ")
      .filter(Boolean)
      .flatMap((word) => (SHORT_FORMS.get(word) ?? word).split(" "))
      .map(stem),
  };
}

// The index

/** Muscles whose name a person would not type as the id reads. */
const MUSCLE_NAMES: Partial<Record<Muscle, string>> = {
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
  body: Biomech;
  name: string[];
  joinedName: string;
  aliases: string[];
  muscles: string[];
  equipment: string[];
};

function entryOf(exercise: CatalogExercise): Entry {
  const muscles = exercise.primary.map(
    (muscle) => `${MUSCLE_NAMES[muscle] ?? muscle} ${REGIONS[muscle] ?? ""}`,
  );
  const equipment = exercise.equipment.map((item) => EQUIPMENT_NAMES[item] ?? item);
  return {
    exercise,
    body: biomech(exercise.id),
    name: words(exercise.name),
    joinedName: fold(exercise.name).replace(/ /g, ""),
    aliases: words(exercise.aliases.join(" ")),
    muscles: words(muscles.join(" ")),
    equipment: words(equipment.length ? equipment.join(" ") : "bodyweight"),
  };
}

let madeIndex: Entry[] | null = null;

/** Made at the first search, so it costs nothing when the app starts. */
const index = (): Entry[] => (madeIndex ??= CATALOG.map(entryOf));

// Filters

const EQUIPMENT_OF: Record<Exclude<EquipmentGroup, "bodyweight" | "station">, string[]> = {
  barbell: ["barbell", "ez-bar", "trap-bar"],
  dumbbell: ["dumbbell"],
  cable: ["cable-machine"],
  machine: ["machine", "smith-machine"],
  kettlebell: ["kettlebell"],
  band: ["resistance-band"],
};

/** Things that you use as they are, without choosing a load. */
const STATION = [
  "bench",
  "pull-up-bar",
  "dip-station",
  "box",
  "gymnastic-rings",
  "ab-wheel",
  "stability-ball",
  "hyperextension-bench",
  "suspension-trainer",
];

function needs({ equipment }: CatalogExercise, group: EquipmentGroup): boolean {
  switch (group) {
    case "bodyweight":
      return equipment.length === 0;
    case "station":
      return equipment.length > 0 && equipment.every((item) => STATION.includes(item));
    default:
      return equipment.some((item) => EQUIPMENT_OF[group].includes(item));
  }
}

/** An empty list or `null` lets everything through. */
function passes({ exercise, body }: Entry, f: Filters): boolean {
  const { primary, secondary, pattern, mechanic, laterality } = exercise;
  const wanted = (muscle: Muscle) =>
    primary.includes(muscle) || (f.includeHelping && secondary.includes(muscle));
  const loaded = (muscle: Muscle) => primary.includes(muscle) || secondary.includes(muscle);
  return (
    (!f.muscles.length || f.muscles.some(wanted)) &&
    !f.without.some(loaded) &&
    (!f.equipment.length || f.equipment.some((group) => needs(exercise, group))) &&
    (!f.patterns.length || (pattern !== null && f.patterns.includes(pattern))) &&
    (!f.joints.length || f.joints.some((joint) => body.joints.includes(joint))) &&
    (!f.plane || body.plane === f.plane) &&
    (!f.force || body.force === f.force) &&
    (!f.position || body.position === f.position) &&
    (!f.mechanic || mechanic === f.mechanic) &&
    (!f.sides || (f.sides === "both") === (laterality === "bilateral"))
  );
}

// Typing mistakes

/** Shorter words are too close to each other to guess. */
const MIN_LENGTH_WITH_MISTAKE = 4;

/** True for one wrong, missing or extra letter, or two neighbouring letters swapped. */
function oneMistake(typed: string, word: string): boolean {
  if (typed.length < MIN_LENGTH_WITH_MISTAKE || Math.abs(typed.length - word.length) > 1) {
    return false;
  }
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  if (typed.length > word.length) return typed.slice(i + 1) === word.slice(i);
  if (typed.length < word.length) return typed.slice(i) === word.slice(i + 1);
  const wrong = typed.slice(i + 1) === word.slice(i + 1);
  const swapped =
    typed[i] === word[i + 1] &&
    typed[i + 1] === word[i] &&
    typed.slice(i + 2) === word.slice(i + 2);
  return wrong || swapped;
}

// Score

/** What a word is worth in each place. A mistake of `0` means that none is allowed there. */
const PLACES = [
  { of: (entry: Entry) => entry.name, found: 30, mistake: 16 },
  { of: (entry: Entry) => entry.aliases, found: 22, mistake: 10 },
  { of: (entry: Entry) => entry.muscles, found: 20, mistake: 9 },
  { of: (entry: Entry) => entry.equipment, found: 18, mistake: 0 },
];
/** The start of a word counts for less than the whole word. */
const START_SHARE = 0.8;
/** For a name that holds everything typed, spaces aside. Only from this length on. */
const WHOLE_QUERY = { minLength: 5, score: 60 };
/** For each word of the name that nobody asked for, so the plain exercise comes first. */
const EXTRA_WORD_COST = 2.5;

/** The best score of one typed word, or 0 when the entry doesn't have it. */
function wordScore(word: string, entry: Entry, allowMistake: boolean): number {
  let best = 0;
  for (const { of, found, mistake } of PLACES) {
    for (const other of of(entry)) {
      if (other === word) best = Math.max(best, found);
      else if (other.startsWith(word)) best = Math.max(best, found * START_SHARE);
      // `stem` may have taken the s of a word that was typed wrong, so it is tried with it too
      else if (
        allowMistake &&
        mistake > best &&
        (oneMistake(word, other) || oneMistake(`${word}s`, other))
      ) {
        best = mistake;
      }
    }
  }
  return best;
}

/** `null` when a word is not found, so every word must fit. */
function scoreOf(entry: Entry, query: Query, allowMistake: boolean): number | null {
  const { rank } = entry.exercise;
  if (!query.words.length) return rank;
  const extraCost = Math.max(0, entry.name.length - query.words.length) * EXTRA_WORD_COST;
  const { minLength, score } = WHOLE_QUERY;
  if (query.joined.length >= minLength && entry.joinedName.includes(query.joined)) {
    return rank + score - extraCost;
  }
  let sum = rank - extraCost;
  for (const word of query.words) {
    const points = wordScore(word, entry, allowMistake);
    if (!points) return null;
    sum += points;
  }
  return sum;
}

function ranked(entries: Entry[], query: Query, allowMistake: boolean): CatalogExercise[] {
  const hits: { exercise: CatalogExercise; score: number }[] = [];
  for (const entry of entries) {
    const score = scoreOf(entry, query, allowMistake);
    if (score !== null) hits.push({ exercise: entry.exercise, score });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name))
    .map((hit) => hit.exercise);
}

/** The exercises that pass the filters and have every word of `q`, best first. */
export function search(f: Filters): CatalogExercise[] {
  const query = readQuery(f.q);
  const entries = index().filter((entry) => passes(entry, f));
  const exact = ranked(entries, query, false);
  return exact.length || !query.words.length ? exact : ranked(entries, query, true);
}
