/**
 * What takes the place of a pool part that loads an injured or hurting place, or that the stage or
 * the pool doesn't allow. Ported from our prototype, but a substitute is never longer in time either.
 */
import type { Muscle } from "../catalog/types";
import { covers, openedLoads, type StageNow } from "./allowed";
import { musclesOf } from "./body";
import type { Body, InjuryArea, Side } from "./body";
import { AREA_OF } from "./bodyState";
import { fitToLevel, type Load, loadsArea, PARTS, type SwimLevel } from "./poolParts";
import type { PoolPart, PoolPartId } from "./poolTypes";

/** `opened`: what the stage of the comeback allows this injury again. A pain has nothing there. */
export type Affected = {
  /** Of the injury. A pain and the area of a comeback without one have none. */
  id?: string | undefined;
  /** Of a pain: the marks that it comes from. A new mark is a new pain. */
  marks?: string[] | undefined;
  area: InjuryArea;
  side: Side | null;
  hurt: boolean;
  muscles: Muscle[];
  opened: Load[];
};

/** Each open injury, and each area that hurts. A pain in the area of an injury is an entry of its own. */
export function affected(body: Body, comeback: StageNow | null): Affected[] {
  const injury = (area: InjuryArea, side: Side | null, opened: Load[], id?: string): Affected => ({
    ...(id !== undefined && { id }),
    area,
    side,
    hurt: false,
    muscles: musclesOf(area),
    opened,
  });
  const all = body.injuries.map((entry) => {
    const own = comeback && covers(comeback, entry);
    return injury(entry.area, entry.side, own ? openedLoads(comeback) : [], entry.id);
  });
  if (comeback?.area && !body.injuries.some((entry) => covers(comeback, entry))) {
    all.unshift(injury(comeback.area, comeback.side, openedLoads(comeback)));
  }
  const hurting = new Map<InjuryArea, { muscles: Muscle[]; marks: string[] }>();
  for (const { id, kind, muscle } of body.marks) {
    if (kind !== "hurt") continue;
    const area = AREA_OF[muscle];
    const { muscles, marks } = hurting.get(area) ?? { muscles: [], marks: [] };
    hurting.set(area, { muscles: [...muscles, muscle], marks: [...marks, id] });
  }
  for (const [area, pain] of hurting) {
    all.push({ area, side: null, hurt: true, ...pain, opened: [] });
  }
  return all;
}

/** Those that this part loads, without what their stage has opened again. */
export function loadedBy(part: PoolPartId, all: Affected[]): Affected[] {
  // An injury takes all muscles of its area, and a pain only those that hurt
  return all.filter(({ area, muscles, hurt, opened }) =>
    loadsArea(part, area, hurt ? muscles : undefined, hurt, opened),
  );
}

const MEDLEYS: PoolPartId[] = ["mednofly", "medfree", "mednobr", "mednoleg"];
const isMedley = (part: PoolPartId) =>
  MEDLEYS.includes(part) || ["medley", "medley2", "strokes"].includes(part);

/** The nearest stroke or medley. It wins also when it is in the plan already. */
function sameKind(part: PoolPartId): PoolPartId[] {
  if (part === "fly") return ["flykick", "kick", "pull", "breast", "back"];
  if (part === "breast") return ["back"];
  return isMedley(part) ? MEDLEYS : [];
}

/** What to try first for an injury or a pain. */
const NEAR: Partial<Record<PoolPartId, PoolPartId[]>> = {
  easy: ["backkick"],
  steady: ["backkick"],
  four: ["backkick"],
  kick: ["backkick"],
  breastkick: ["backkick"],
  turn: ["backkick"],
  stopgo: ["backkick"],
  sprint: ["backkick"],
  repeat: ["backkick"],
  fast: ["backkick"],
  jump: ["lunge", "backkick"],
  scissor: ["lunge", "backkick"],
  kcorner: ["lunge", "backkick"],
  headup: ["roll", "steady"],
  break: ["roll", "steady"],
};

/** What to try first when the stage doesn't allow the part. */
const EASIER: Partial<Record<PoolPartId, PoolPartId[]>> = {
  roll: ["steady"],
  eggmove: ["egg"],
  eggball: ["egg"],
  pickup: ["egg"],
  egghands: ["egg"],
  khands: ["egg"],
  fake: ["egg"],
  pass: ["egg"],
  easythrow: ["egg"],
  longpass: ["steady"],
  dribble: ["roll", "steady"],
  sprint: ["steady", "backkick"],
  turn: ["steady", "backkick"],
  repeat: ["steady", "backkick"],
  fast: ["steady"],
  four: ["steady"],
  headup: ["roll", "steady"],
  break: ["roll", "steady"],
  stopgo: ["eggmove", "egg"],
  eggwall: ["egg"],
  shoot: ["egg"],
  driveshot: ["eggmove", "egg"],
  counter: ["steady"],
  oneone: ["egg"],
  press: ["egg"],
  post: ["eggmove", "egg"],
  jump: ["lunge", "egg"],
  lunge: ["egg"],
  scissor: ["lunge", "egg"],
  kcorner: ["lunge", "egg"],
};

/** For every part, when nothing in its own lists fits. */
// prettier-ignore
const ANY: PoolPartId[] = [
  "flykick", "kick", "pull", "breast", "back", "egg", "eggmove", "eggfwd", "lunge", "scull", "roll",
  "zigzag", "steady", "easy",
];

/** From this many seconds in one repeat, the substitute with the nearest time comes first. */
const LONG_SECONDS = 60;

/** Seconds per 100 m. Without a known pace a substitute has to be short enough at both. */
export const UNKNOWN_PACE = [90, 180];

/**
 * The part that is done instead, or null when nothing fits and the part is left out.
 * `used` is what the plan has already. `free` is what the stage and the pool allow, and `first`
 * goes before all lists. `pace` is the steady pace of the person, in seconds per 100 m.
 */
export function poolSubstitute(
  part: PoolPart,
  all: Affected[],
  used: PoolPartId[],
  level: SwimLevel,
  free: (part: PoolPartId) => boolean = () => true,
  first: PoolPartId[] = [],
  pace: number | null = null,
): PoolPart | null {
  const id = part.part;
  const paces = pace === null ? UNKNOWN_PACE : [pace];
  const slowest = Math.max(...paces);
  // Sculling works the hands
  const arm = all.some(({ area }) => area === "shoulder" || area === "arm");
  const doses = (list: PoolPartId[]): PoolPart[] =>
    list
      .filter((other) => other !== id && !(arm && other === "scull"))
      .filter((other) => free(other) && loadedBy(other, all).length === 0)
      .map((other) => doseOf(part, fitToLevel(PARTS[other].usual, level), paces))
      .filter((dose) => dose !== null);
  const pick = (list: PoolPart[]) => list.find((dose) => !used.includes(dose.part)) ?? list[0];

  const lists = [
    ...(loadedBy(id, all).length > 0 ? (NEAR[id] ?? []) : []),
    ...(loadedBy(id, all).length === 0 || !free(id) ? (EASIER[id] ?? []) : []),
  ];
  const near = pick(doses(first)) ?? doses(sameKind(id))[0] ?? pick(doses(lists));
  if (near) return near;

  const other = (dose: PoolPart) => Number(PARTS[dose.part].trains !== PARTS[id].trains);
  const gap = (dose: PoolPart) =>
    (part.seconds ?? 0) >= LONG_SECONDS
      ? Math.abs(secondsOf(dose, slowest) - secondsOf(part, slowest))
      : 0;
  return pick(doses(ANY).sort((a, b) => other(a) - other(b) || gap(a) - gap(b))) ?? null;
}

/** All repeats together, without the rests. */
export function secondsOf({ part, repeats, meters = 0, seconds }: PoolPart, pace: number): number {
  return repeats * (seconds || (meters / 100) * (pace + PARTS[part].pace));
}

/**
 * `own` made short enough for the part it replaces, in meters, repeats and time, or null when the
 * shortest is still too long.
 */
function doseOf(part: PoolPart, own: PoolPart, paces: number[]): PoolPart | null {
  const inMeters = !part.seconds && !own.seconds;
  const total = part.repeats * (part.meters ?? 0);
  const fits = (dose: PoolPart): boolean =>
    (!inMeters || dose.repeats * (dose.meters ?? 0) <= total) &&
    (!dose.reps || !part.reps || dose.repeats * dose.reps <= part.repeats * part.reps) &&
    // Fewer repeats would take a stroke out of a medley, so there only the meters count
    ((isMedley(part.part) && isMedley(own.part)) ||
      paces.every((pace) => secondsOf(dose, pace) <= secondsOf(part, pace) + 0.001));
  const shorten = (dose: PoolPart): PoolPart | null => {
    for (let repeats = dose.repeats; repeats > 0; repeats--) {
      if (fits({ ...dose, repeats })) return { ...dose, repeats };
    }
    return null;
  };

  const { reps } = own;
  const dose = reps && part.reps ? { ...own, reps: Math.min(reps, part.reps) } : own;
  if (!dose.meters || dose.seconds) return shorten(dose);
  // Never below 25 m, because most pools have no shorter length
  const meters = Math.min(dose.meters, inMeters ? Math.max(25, part.meters ?? 0) : dose.meters);
  const restSeconds = !inMeters
    ? dose.restSeconds
    : meters < dose.meters
      ? part.restSeconds
      : Math.max(part.restSeconds, dose.restSeconds);
  // A shorter distance gives more repeats, up to the same total
  const repeats = Math.floor((dose.repeats * dose.meters) / meters);
  const fitted = { ...dose, meters, repeats, restSeconds };
  const short = shorten(fitted);
  if (short) return short;
  // One repeat is too long, so it loses 25 m at a time
  for (let less = Math.ceil(meters / 25) * 25 - 25; less >= 25; less -= 25) {
    const one = { ...fitted, meters: less, repeats: 1 };
    if (fits(one)) return one;
  }
  return null;
}
