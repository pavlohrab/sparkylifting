/** Which machine instead when something hurts (table 5.2). The stricter cell counts. */
import type { Allowed, InjuryArea, Muscle, Swap, SwapColumn } from "../types";
import { SWAP } from "../words";

/** A row of table 5.2. */
export type PainRow =
  "shoulder" | "arm" | "back" | "hip" | "knee" | "ankle" | "chest" | "head" | "other";

/* The app's areas and muscles, and the body words of the research, as rows of the table. */
const ALIAS: Partial<Record<InjuryArea | Muscle | string, PainRow>> = {
  thigh: "knee",
  quads: "knee",
  hamstrings: "knee",
  buttock: "hip",
  glutes: "hip",
  groin: "hip",
  adductors: "hip",
  neck: "shoulder",
  foot: "ankle",
  calf: "ankle",
  calves: "ankle",
  shin: "ankle",
  shins: "ankle",
  "lower-back": "back",
  "upper-back": "back",
  biceps: "arm",
  triceps: "arm",
  forearms: "arm",
  lats: "chest",
  abs: "chest",
  obliques: "chest",
  "rotator-cuff": "shoulder",
  "front-delts": "shoulder",
  "side-delts": "shoulder",
  "rear-delts": "shoulder",
  delts: "shoulder",
  traps: "shoulder",
};
const Y: Allowed = "yes";
const Z: Allowed = "easy";
const N: Allowed = "no";

type Row = {
  /* flat walk, incline, run, elliptical, row */
  cells: readonly [Allowed, Allowed, Allowed, Allowed, Allowed];
  /* what we suggest, the first that is allowed */
  suggest: readonly string[];
  say: string;
  swim?: string;
};
export const TABLE: Record<PainRow, Row> = {
  shoulder: { cells: [Y, Y, Z, Y, N], suggest: ["tread"], say: SWAP.walkingFine },
  arm: { cells: [Y, Y, Y, Y, N], suggest: ["tread"], say: SWAP.walkingFine },
  back: { cells: [Z, N, N, Z, N], suggest: ["tread"], say: SWAP.flatWalk },
  hip: { cells: [Z, N, N, Z, N], suggest: ["tread", "ellip"], say: SWAP.flatWalk },
  knee: { cells: [Z, N, N, Z, N], suggest: ["tread"], say: SWAP.flatWalk, swim: SWAP.walkOrBuoy },
  ankle: { cells: [Z, N, N, Z, Z], suggest: ["swim"], say: "", swim: SWAP.pullBuoy },
  chest: { cells: [Y, Y, Z, Y, N], suggest: ["tread"], say: SWAP.walkingFine },
  head: { cells: [N, N, N, N, N], suggest: [], say: SWAP.doctor },
  other: { cells: [Z, N, N, Z, N], suggest: ["tread"], say: SWAP.flatWalk },
};
const isRow = (a: string): a is PainRow => Object.hasOwn(TABLE, a);
/** A body word as a row of table 5.2. */
export const area = (word: string): PainRow => ALIAS[word] ?? (isRow(word) ? word : "other");

/* bike (12-bike.md, a proposal), stair climber, ski erg, rope, other jumps, floor, battle ropes and boxing, arm ergometer (13) */
const MORE = ["bike", "climb", "ski", "rope", "jump", "floor", "ropes", "armerg"];
const CELLS: Record<PainRow, readonly Allowed[]> = {
  shoulder: [Y, Y, N, N, Z, N, N, N],
  arm: [Y, Y, N, N, Z, N, N, N],
  back: [Z, N, N, N, N, N, N, Z],
  hip: [Z, N, Z, N, N, N, Z, Y],
  knee: [Z, N, Z, N, N, N, Z, Y],
  ankle: [Z, N, Z, N, N, N, Z, Y],
  chest: [Y, Y, N, Z, Z, N, N, N],
  head: [N, N, N, N, N, N, N, N],
  other: [Z, N, N, N, N, N, N, N],
};
const COL: Record<string, number> = { tread: 0, walk: 0, incline: 1, run: 2, ellip: 3, row: 4 };

const JUMPS =
  /jump|burpee|high-knee|mountain-climber|squat-thrust|shuffle|shuttle|stair-running|skater|(^|-)hop/;
/** An exercise or a column that means jumping. */
export const jumps = (x: string | null | undefined) =>
  x === "rope" || x === "jump" || JUMPS.test(x || "");

/** Which column an exercise of the timer uses. */
export const timerColumn = (ex: string): SwapColumn =>
  ex === "ski-erg"
    ? "ski"
    : ex === "arm-ergometer"
      ? "armerg"
      : ex === "jump-rope"
        ? "rope"
        : ex === "walking"
          ? "tread"
          : /^stair/.test(ex)
            ? "climb"
            : /battle-rope|shadowbox/.test(ex)
              ? "ropes"
              : /shuffle|shuttle|jumping|knee/.test(ex)
                ? "jump"
                : "floor";

const RANK: Record<Allowed, number> = { yes: 0, easy: 1, no: 2 };
/* "swim" has no column, so it is never read here */
const cell = (machine: string, word: string): Allowed => {
  const row = area(word);
  const found = MORE.includes(machine)
    ? CELLS[row][MORE.indexOf(machine)]
    : TABLE[row].cells[COL[machine] ?? -1];
  return found ?? N;
};
export const worst = (machine: string, areas: readonly string[]): Allowed =>
  areas.reduce<Allowed>((a, x) => (RANK[cell(machine, x)] > RANK[a] ? cell(machine, x) : a), Y);
export const loads = (machine: string, word: string) => cell(machine, word) !== Y;

/** `instead` is a machine key, "swim" or null. `swimOn`: whether the person sees swimming. */
export function swap(
  machine: string,
  areas: string | readonly (string | null | undefined)[] | null | undefined,
  swimOn = false,
): Swap {
  const list = (typeof areas === "string" ? [areas] : (areas ?? [])).filter(
    (a): a is string => !!a,
  );
  const ok = worst(machine, list);
  const key = [...list].sort((a, b) => RANK[cell(machine, b)] - RANK[cell(machine, a)])[0];
  const row = key ? TABLE[area(key)] : undefined;
  const allowed = (m: string) => m === "swim" || (m !== machine && worst(m, list) !== N);
  const instead = row ? [...row.suggest, "tread", "ellip", "row"].find(allowed) || null : null;
  const upper = () => list.some((a) => ["shoulder", "arm", "chest"].includes(area(a)));
  let say = ok === Y ? SWAP.yes : ok === Z ? SWAP.easy : SWAP.no;
  if (ok !== N && machine === "ellip" && upper()) say = SWAP.fixedBar;
  if (ok !== N && machine === "ellip" && list.some((a) => area(a) === "ankle")) say += SWAP.heels;
  if (ok !== N && machine === "bike" && upper()) say = SWAP.noStanding;
  const also = row && ((swimOn && row.swim) || row.say);
  if (ok !== Y && also) say += " " + also;
  return { ok, say, instead, ...(say.startsWith(SWAP.noStanding) ? { noStand: true } : {}) };
}
