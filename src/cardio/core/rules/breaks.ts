/** Breaks (section 2.4). */
import type { Break, Entry } from "../types";
import { sorted } from "./effort";
import { hasRun } from "./muscles";
import { down } from "./numbers";

export const onMachine = (e: Entry, machine: string) =>
  e.kind === undefined &&
  (machine === "run" ? hasRun(e) || e.machine === "run" : e.machine === machine);

export function gap(machine: string, log: readonly Entry[], today: number) {
  const past = log.filter((e) => e.day <= today);
  const own = past.filter((e) => onMachine(e, machine));
  return gapSince(
    machine,
    today,
    Math.max(...own.map((e) => e.day)),
    Math.max(...past.map((e) => e.day)),
  );
}
/** `gap` from the last day on the machine and the last day of any cardio, -Infinity for never. */
export function gapSince(machine: string, today: number, lastOwn: number, last: number) {
  if (lastOwn === -Infinity) return { days: 0, never: true };
  const off = today - lastOwn;
  let days = machine === "run" ? off : today - last;
  if (off >= 56) days = Math.max(days, 56);
  else if (machine !== "run" && off >= 28) days = Math.max(days, 21);
  return { days, never: false };
}
/** 0 to 4. An illness counts one more. */
export const level = (days: number, ill?: boolean) => {
  const i = days >= 56 ? 4 : days >= 28 ? 3 : days >= 21 ? 2 : days >= 10 ? 1 : 0;
  return ill ? Math.min(4, i + 1) : i;
};
export const MAXB: readonly (number | null)[] = [null, null, 3, 2, 2];
export const backWeek = (w: number, i: number, offset = 0) =>
  Math.max(
    1,
    i === 0
      ? w + offset
      : i === 1
        ? w - 1 + offset
        : i === 2
          ? w - 2 + offset
          : i === 3
            ? Math.floor((w + offset) / 2)
            : 1,
  );
export const shorter = (min: number, i: number) =>
  i < 2 ? min : i === 4 ? 10 : down(Math.max(10, min * ([1, 1, 0.8, 0.6][i] ?? 1)));

export function afterBreak(
  machine: string,
  log: readonly Entry[],
  today: number,
  { week, min, ill }: { week?: number; min?: number; ill?: boolean } = {},
): Break {
  const g = gap(machine, sorted(log), today);
  const i = g.never ? 4 : level(g.days, ill);
  return {
    days: g.never ? null : g.days,
    row: i,
    entry: i === 4,
    max: MAXB[i] ?? null,
    week: week === undefined ? undefined : Math.min(week, backWeek(week, i)),
    min: min === undefined ? (i === 4 ? 10 : undefined) : shorter(min, i),
  };
}
