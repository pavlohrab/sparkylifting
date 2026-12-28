/** The one-minute ladder, L1 to L8 (9-start.md 2.2). Up after "Too easy" or the second "Just right". */
import type { CardioEntry, Machine, NextKind } from "../types";
import { WHY } from "../words";
import { FIRST } from "./start";
import { last } from "./numbers";

export const MINI = /^(row|tread|ellip|bike|climb)-mini(?:-(\d+))?$/;
const miniId = (m: Machine, n: number) => (n === 1 ? `${m}-mini` : `${m}-mini-${n}`);

export type Small = { id: string; row: number; kind: NextKind; why: string };

export function mini(
  machine: Machine,
  own: readonly CardioEntry[],
  breakLevel: number,
  { answer, plan }: { answer?: string; plan?: boolean } = {},
): Small | null {
  const list = own.filter((e) => MINI.test(e.id));
  const first = FIRST[machine];
  if (!list.length) {
    if (answer !== "short" || !first || (machine === "row" && !own.some((e) => e.id === "row-r1")))
      return null;
    return { id: miniId(machine, 1), row: 11, kind: "go", why: WHY.oneMinute };
  }
  if (answer !== "short" && !MINI.test(last(own).id)) return null;
  let n = 1;
  let okAt = 0;
  let hard = 0;
  let stops = 0;
  let row = 11;
  let kind: NextKind = "go";
  let why = "";
  for (const e of list) {
    const did = Number(MINI.exec(e.id)?.[2] || 1);
    if (did !== n) {
      n = did;
      okAt = 0;
    }
    if (e.hurt || e.eased) {
      row = e.eased ? 6 : 2;
      kind = "same";
      why = WHY.sameAsLast;
      continue;
    }
    if (e.feel === "hard") {
      hard++;
      okAt = 0;
      row = 8;
      kind = "same";
      why = WHY.miniHard;
      if (hard >= 2 && n > 1) {
        hard = 0;
        n--;
        kind = "down";
        why = WHY.miniBack;
      }
      continue;
    }
    hard = 0;
    if (e.done < 0.8 * e.planned) {
      stops++;
      okAt = 0;
      row = 7;
      kind = "same";
      why = WHY.stoppedRepeat;
      if (stops >= 3 && n > 1) {
        stops = 0;
        n--;
        kind = "lighter";
        why = WHY.miniThree;
      }
      continue;
    }
    stops = 0;
    if (e.feel === "ok") okAt++;
    if (e.feel === "easy" || okAt >= 2) {
      n = e.feel === "easy" && n === 1 ? 4 : n + 1;
      okAt = 0;
      row = 10;
      kind = "up";
      why = WHY.miniUp;
    } else {
      row = 11;
      kind = "same";
      why = WHY.sameAsLast;
    }
  }
  /* once another workout followed the ladder, the free workouts go on from there */
  if (n > 8)
    return plan || !MINI.test(last(own).id) || !first
      ? null
      : { id: first, row: 10, kind: "up", why: WHY.miniDone };
  if (breakLevel >= 2) return { id: miniId(machine, 1), row: 4, kind: "back", why: WHY.miniBreak };
  return { id: miniId(machine, n), row, kind, why };
}
