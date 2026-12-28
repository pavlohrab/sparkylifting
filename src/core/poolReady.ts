/**
 * The ready-made pool routines, ported from our prototype. One for a public pool needs no ball and
 * no deep corner in any part, so the ones with eggbeater work and jumps are for a team training.
 */
import { fitToLevel, PARTS, type SwimLevel } from "./poolParts";
import type { Place } from "./poolPlace";
import type { PoolPartId } from "./poolTypes";
import type { PoolRoutine } from "./routineTypes";

export type Ready = {
  name: string;
  sport: PoolRoutine["sport"];
  place: Place;
  parts: PoolPartId[];
};

/** Every one starts and ends with easy swimming. */
const ready = (
  sport: Ready["sport"],
  place: Place,
  name: string,
  ...main: PoolPartId[]
): Ready => ({ name, sport, place, parts: ["easy", ...main, "easy"] });

export const READY: Ready[] = [
  ready("swim", "team", "Endurance", "catchup", "steady"),
  ready("swim", "team", "Hard 4 minutes", "catchup", "four"),
  ready("swim", "team", "Technique", "catchup", "single", "scull", "side"),
  ready("swim", "team", "All strokes", "back", "breast", "fly", "steady"),
  ready("swim", "team", "Medley", "fly", "back", "breast", "strokes", "medley"),
  ready("polo", "alone", "Water polo fitness", "sprint", "turn", "break"),
  ready("polo", "team", "Water polo legs", "egg", "egghands", "eggmove", "backpolo"),
  ready("polo", "team", "Speed and power", "jump", "lunge", "sprint"),
  ready("polo", "team", "Ball skills", "dribble", "pickup", "pass", "fake", "shoot"),
  ready("polo", "team", "With a partner", "press", "post", "longpass", "oneone"),
  ready("polo", "team", "Goalkeeper", "egg", "kside", "khands", "kcorner"),
];

/** As a routine that isn't saved yet, with every part as long as the level allows. */
export const readyRoutine = (
  { name, sport, place, parts }: Ready,
  level: SwimLevel,
  id: string,
  folder: string,
): PoolRoutine => ({
  id,
  name,
  folder,
  sport,
  place,
  parts: parts.map((part) => fitToLevel(PARTS[part].usual, level)),
});
