/** When a test is offered. */
import type { Me } from "../types";

/**
 * A test or a distance is offered only to somebody who is close to it. `E` is the easy split,
 * `minutes` the longest without a stop.
 */
export function offerTest(id: string, me: Me = {}): boolean {
  const min = me.minutes;
  if (id === "row-t3")
    return !!me.E && me.E * 10 * 0.93 <= 1500 && (min === undefined || min >= 20);
  if (id === "row-t2") return !!me.E && (min || 0) >= 10;
  if (id === "row-t1" || id === "row-30") return (min || 0) >= (id === "row-30" ? 20 : 10);
  if (id === "climb-find") return (min || 0) >= 5;
  if (id === "run-5k-w8-c") return (min || 0) >= 30;
  return true;
}
