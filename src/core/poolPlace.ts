/**
 * What a part needs besides the swimmer, how it is done in a public pool and what can take its
 * place, ported from our prototype.
 */
import { fitToLevel, PARTS, partText, type SwimLevel } from "./poolParts";
import type { PoolPart, PoolPartId } from "./poolTypes";

/**
 * `deep` is deep water at the edge, one person wide, and `room` is free water to stop in or to
 * cross. A part without `deep` is swum in the lane.
 */
export type Need = "deep" | "room" | "ball" | "partner" | "goal" | "board" | "buoy";

/** `alone` is a public pool and `team` a team training. */
export type Place = "alone" | "team";

export const NEEDS: Record<PoolPartId, Need[]> = {
  easy: [],
  steady: [],
  four: [],
  fast: [],
  back: [],
  breast: [],
  fly: [],
  catchup: [],
  single: [],
  scull: [],
  side: [],
  flykick: [],
  headup: [],
  backpolo: [],
  roll: [],
  backkick: [],
  wallkick: [],
  break: [],
  medley: [],
  medley2: [],
  strokes: [],
  mednofly: [],
  medfree: [],
  mednobr: [],
  mednoleg: [],
  kick: ["board"],
  breastkick: ["board"],
  pull: ["buoy"],
  egg: ["deep"],
  egghands: ["deep"],
  eggwall: ["deep"],
  khands: ["deep"],
  jump: ["deep"],
  lunge: ["deep"],
  scissor: ["deep"],
  sprint: ["room"],
  repeat: ["room"],
  turn: ["room"],
  zigzag: ["room"],
  eggmove: ["deep", "room"],
  eggfwd: ["deep", "room"],
  stopgo: ["deep", "room"],
  kside: ["deep", "goal"],
  kcorner: ["deep", "goal"],
  dribble: ["ball"],
  eggball: ["ball", "deep"],
  pickup: ["ball", "deep"],
  fake: ["ball", "deep"],
  pass: ["ball", "deep"],
  easythrow: ["ball", "goal", "deep"],
  shoot: ["ball", "goal", "deep"],
  driveshot: ["ball", "goal", "room", "deep"],
  counter: ["ball", "goal", "room", "deep"],
  press: ["partner", "deep"],
  post: ["partner", "deep"],
  longpass: ["ball", "partner"],
  oneone: ["ball", "partner", "deep"],
};

/** A public pool has nothing besides the corner. */
const HAS: Record<Place, Need[]> = {
  alone: ["deep"],
  team: ["ball", "partner", "goal", "board", "buoy", "deep", "room"],
};

const GAP = "Wait for a gap.";
const LAST5 = "Slow down for the last 5 m.";
const FRONT = "Roll onto your front before the wall.";
const DEEP = "Deep end, within reach of the edge. Hold it to rest.";
const NEAR_WALL = "An arm’s length from the wall.";

/** How a part is done in a public pool. With a form it needs nothing but the deep corner. */
type Form = {
  name?: string;
  how?: string;
  /** Comes after the text. */
  more?: string;
  /** One whole length, because nobody can stop halfway in a lane. */
  length?: true;
  /** At least this long. */
  rest?: number;
  /** The eggbeater hold of the person, at least 4 times. */
  hold?: true;
};

const FORMS: Partial<Record<PoolPartId, Form>> = {
  sprint: {
    length: true,
    how: `Start floating next to the wall. Sprint to about 15 m, then swim slowly to the other side. ${GAP}`,
  },
  repeat: {
    length: true,
    how: `Swim the whole length fast. Every one should look the same. ${LAST5} ${GAP}`,
  },
  fast: { more: `${LAST5} ${GAP}` },
  turn: {
    length: true,
    rest: 45,
    how: `Start upright with your face to the wall. Sit up for 3 seconds, turn, sprint 5 m, then swim slowly to the other side. ${GAP}`,
  },
  stopgo: {
    how: "Swim 5 m fast, then slowly. At the wall, sit up in the eggbeater for 3 seconds.",
  },
  eggmove: { hold: true, how: "Stay at the edge. Move one meter to the side and back." },
  eggfwd: { hold: true, how: "Stay at the edge. Move one meter forward and back." },
  kside: {
    name: "Side steps",
    how: "Move two steps to the side and back, with your hands just over the water.",
  },
  kcorner: { how: "Jump up and to one side. Change sides." },
  pull: { name: "Arms only", how: "Keep your legs still and pull long." },
  backpolo: { more: FRONT },
};

/** What the part needs and the place doesn't have. `corner`: there is a free deep corner. */
export function lacking(
  part: PoolPartId,
  day: { place: Place; noBall: boolean; corner: boolean },
): Need[] {
  return NEEDS[part].filter((need) => {
    if (need === "deep") return !day.corner;
    if (day.place === "alone" && FORMS[part]) return false;
    return !HAS[day.place].includes(need) || (need === "ball" && day.noBall);
  });
}

const ofStrokes = ({ part }: PoolPart) => part === "strokes" || part.startsWith("med");

/**
 * The part with each repeat ending at a wall, and never more meters than it had. It stays as it is
 * when that can't be done: the length is more than the person swims without stopping, or there
 * is less than one length of it. A medley stays, because each stroke of it has its own distance.
 */
export function atWall(part: PoolPart, poolMeters: number, level: SwimLevel): PoolPart {
  const { repeats, meters, seconds } = part;
  if (!meters || seconds || poolMeters <= 25 || meters % poolMeters === 0) return part;
  const longer = Math.ceil(meters / poolMeters) * poolMeters;
  const times = Math.floor((repeats * meters) / longer);
  if (longer > level || times === 0 || ofStrokes(part)) return part;
  return { ...part, repeats: times, meters: longer };
}

/** The part as it is done in this place. */
export const inPlace = (
  part: PoolPart,
  place: Place,
  poolMeters: number,
  level: SwimLevel,
): PoolPart =>
  place === "alone" ? publicForm(part, poolMeters, level).part : atWall(part, poolMeters, level);

/**
 * What a change by hand starts from, as it is on the screen: with whole lengths, a longer pool has
 * fewer repeats than the part is written with.
 */
export function asShown(part: PoolPart, place: Place, poolMeters: number, level: SwimLevel) {
  if (place === "team" || poolMeters <= 25 || !FORMS[part.part]?.length)
    return atWall(part, poolMeters, level);
  return { ...publicForm(part, poolMeters, level).part, restSeconds: part.restSeconds };
}

/** Whether a repeat ends between two walls of a pool longer than 25 m. */
export const isHalfway = ({ meters, seconds }: PoolPart, poolMeters: number): boolean =>
  poolMeters > 25 && !!meters && !seconds && meters % poolMeters !== 0;

/** The part as it is done in a public pool. */
export function publicForm(
  part: PoolPart,
  poolMeters: number,
  level: SwimLevel,
): { part: PoolPart; name: string; how: string } {
  const info = PARTS[part.part];
  const form = FORMS[part.part] ?? {};
  const text = partText(part);
  let done = { ...(form.length ? part : atWall(part, poolMeters, level)) };
  if (form.length) {
    const { seconds: _, ...length } = { ...part, meters: 25 };
    // One that has this length already was counted for it
    done =
      poolMeters > 25 && part.meters === poolMeters
        ? { ...length, meters: poolMeters }
        : atWall(length, poolMeters, level);
  }
  if (form.rest) done.restSeconds = Math.max(form.rest, part.restSeconds);
  if (form.hold) {
    delete done.meters;
    done.repeats = Math.max(4, part.repeats);
    done.seconds = fitToLevel(PARTS.egg.usual, level).seconds;
    done.restSeconds = 30;
  }
  const how = [
    form.how ?? text.how,
    form.more,
    NEEDS[part.part].includes("deep") ? DEEP : "",
    info.loads.includes("jump") ? NEAR_WALL : "",
  ];
  return { part: done, name: form.name ?? text.name, how: how.filter(Boolean).join(" ") };
}

/** What to try first when the pool lacks something for a part. An empty list leaves it out. */
const WITHOUT: Partial<Record<PoolPartId, PoolPartId[]>> = {
  kick: ["backkick"],
  breastkick: ["backkick"],
  dribble: ["headup", "backpolo", "roll"],
  pickup: ["egghands", "egg", "scull"],
  fake: ["khands", "egg"],
  pass: ["eggmove", "egg"],
  shoot: ["lunge", "jump", "egg"],
  driveshot: ["stopgo", "sprint", "eggfwd"],
  counter: ["break", "steady"],
  press: ["eggwall", "egg"],
  post: ["eggfwd", "egg"],
  longpass: ["backpolo", "roll"],
  oneone: ["lunge", "egg"],
  eggball: ["egghands", "egg"],
  zigzag: ["roll"],
  easythrow: [],
};

/** Without the corner a jump becomes something fast, and staying up becomes kicking. */
const noCorner = (part: PoolPartId): PoolPartId[] =>
  PARTS[part].loads.includes("jump")
    ? ["sprint", "backkick", "backpolo"]
    : ["wallkick", "backpolo", "backkick"];

/**
 * The parts to try in place of one, the first choice first. It knows nothing about injuries, so
 * whoever takes from the list still has to ask what loads them.
 */
export function insteadOf(part: PoolPartId, lacks: Need[]): PoolPartId[] {
  const without = lacks.some((need) => need !== "deep") ? WITHOUT[part] : undefined;
  if (without && !without.length) return [];
  const list = [...(without ?? []), ...(lacks.includes("deep") ? noCorner(part) : [])];
  const inLane = (id: PoolPartId) => !NEEDS[id].includes("deep");
  return [...new Set(list)].filter((id) => id !== part && (!inLane(part) || inLane(id)));
}
