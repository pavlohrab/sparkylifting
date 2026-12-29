/** Free workouts on the ladder of minutes. Every step has its own workout. */
import { at } from "../at";
import { sessionById } from "../sessions";
import type { Entry, Machine } from "../types";
import { WHY } from "../words";
import { gap, level, onMachine, shorter } from "./breaks";
import { isCardio, sorted } from "./effort";
import { LADDER } from "./numbers";
import { lighterDone, type Last } from "./plan";

export const FREE: Record<Machine, string[]> = {
  /* walks stop growing at 45 minutes */
  tread: [...LADDER.filter((n) => n < 45), 45].map((n) =>
    n === 45
      ? "tread-steady45"
      : n <= 20
        ? `tread-walk-${n}m`
        : n === 30
          ? "tread-steady30"
          : `tread-steady-${n}m`,
  ),
  ellip: LADDER.map((n) =>
    n === 10 ? "ellip-first10" : [12, 20, 30].includes(n) ? `ellip-easy${n}` : `ellip-easy-${n}m`,
  ),
  row: LADDER.map((n) => (n === 10 ? "row-r3" : `row-easy-${n}m`)),
  bike: [10, 12, 15, 20, 25, 30, 35, 40, 45].map((n) => "bike-easy" + n),
  climb: [
    "climb-mini-8",
    "climb-easy12",
    "climb-easy14",
    "climb-easy16",
    "climb-floors",
    "climb-steady",
  ],
  run: [
    "run-first",
    "run-ones",
    "run-threes",
    "run-half",
    "run-5k-w1-a",
    ...[33, 36, 39, 42, 45].map((n) => `run-easy-${n}m`),
  ],
};
export const minOf = (id: string) => sessionById(id).min;
/* the step before the first one that is longer. The running list is not sorted by total time */
const idx = (m: Machine, min: number) => {
  const k = FREE[m].findIndex((id) => minOf(id) > min + 1e-9);
  return k < 0 ? FREE[m].length - 1 : Math.max(0, k - 1);
};
export const freeId = (m: Machine, min: number) => at(FREE[m], idx(m, min));

export function free(machine: Machine, log: readonly Entry[], t0 = 10, skip = 0) {
  const list = FREE[machine];
  const running = machine === "run";
  const st = {
    id: "",
    t: 10,
    ok: 0,
    hard: 0,
    hardLow: 0,
    notch: 0,
    max: null as number | null,
    light: 0,
    stops: 0,
    count: 0,
    held: false,
    seen: [] as Entry[],
    last: { row: 11, kind: "go", why: WHY.newMachine } as Last,
  };
  let step = idx(machine, t0);
  let any = false;
  let grew = -Infinity;
  const to = (k: number) => {
    step = Math.max(0, Math.min(list.length - 1, k));
    st.id = at(list, step);
    st.t = minOf(st.id);
  };
  to(step);
  for (const [n, e] of log.entries()) {
    if (n >= skip && isCardio(e) && onMachine(e, machine)) {
      const g = gap(machine, st.seen, e.day);
      const i = g.never ? 0 : level(g.days, e.ill);
      if (i >= 2) {
        to(idx(machine, shorter(st.t, i)));
        st.ok = 0;
        st.notch = 0;
        st.hard = 0;
      }
      /* an empty workout only ever gives a longer step, and none when it was too hard */
      if (e.free) {
        const k = idx(machine, e.done / 60);
        if (k > step && e.feel !== "hard" && !e.eased) {
          to(k);
          st.ok = 0;
        }
        st.seen = [...st.seen, e];
        continue;
      }
      st.count++;
      st.held = false;
      if (!e.eased && !e.hurt) {
        const k = list.includes(e.id) ? list.indexOf(e.id) : idx(machine, e.planned / 60);
        const other = list[step] !== e.id;
        /* stopped early: a step that was only just reached is taken back, and nothing moves up */
        if (e.done < 0.8 * e.planned && e.feel !== "hard" && k >= step - 1) {
          if (k < step) {
            to(k);
            grew = -Infinity;
          }
          st.ok = 0;
        }
        /* a shorter workout that somebody chose does not move the step down */
        if (!any && st.count === 1) {
          to(k);
          st.ok = 0;
        } else if (other && k > step) {
          to(k);
          st.ok = 0;
        } else if (other && k < step && e.done >= 0.8 * e.planned) {
          st.seen = [...st.seen, e];
          continue;
        }
        any = true;
        if (e.feel === "hard") {
          st.hard++;
          st.ok = 0;
          st.notch = -1;
          st.light = 0;
          if (step === 0) {
            st.hardLow++;
            st.max = 2;
            st.last = {
              row: 8,
              kind: "lighter",
              why: st.hardLow >= 4 ? WHY.staysHard : WHY.firstWeekHard,
            };
          } else if (st.hard >= 2) {
            st.hard = 0;
            to(step - 1);
            st.last = { row: 8, kind: "down", why: WHY.stepShorter };
          } else st.last = { row: 8, kind: "down", why: WHY.sameLengthLighter };
        } else if (e.done < 0.8 * e.planned) {
          st.hard = 0;
          st.stops++;
          if (st.stops >= 3) {
            st.stops = 0;
            to(step - 1);
            st.last = { row: 7, kind: "lighter", why: WHY.stoppedThree };
          } else st.last = { row: 7, kind: "same", why: WHY.stoppedRepeat };
        } else {
          st.hard = 0;
          st.stops = 0;
          st.notch = 0;
          st.max = null;
          if (e.feel === "easy" || e.feel === "ok") st.ok++;
          /* running takes two good ones, also after an easy one */
          if ((e.feel === "easy" && !running) || st.ok >= 2) {
            const walks = list.indexOf("tread-walk-20m");
            const walking = step < walks;
            const longer = step < list.length - 1;
            /* longer once in 7 days at most. The continuous walks are not held */
            if (!walking && longer && e.day - grew < 7) {
              st.held = e.feel === "easy";
              st.last = { row: 11, kind: "same", why: WHY.weekly };
              st.seen = [...st.seen, e];
              continue;
            }
            st.last = longer
              ? { row: 10, kind: "up", why: WHY.longer }
              : { row: 10, kind: "same", why: WHY.longEnough };
            if (!walking && longer) grew = e.day;
            /* on the continuous walks "Too easy" is two steps: 10, 14, 18, 20 */
            to(e.feel === "easy" && walking ? Math.min(step + 2, walks) : step + 1);
            st.ok = 0;
          } else st.last = { row: 11, kind: "same", why: WHY.sameAsLast };
        }
      } else {
        if (e.hurt) st.light = 0;
        else if (lighterDone(st, e)) st.hard = 0;
        st.last = e.eased
          ? { row: 6, kind: "same", why: WHY.sameAsLast }
          : { row: 2, kind: "same", why: WHY.painDoesNotCount };
      }
    }
    st.seen = [...st.seen, e];
  }
  return st;
}

export type Length = 10 | 20 | 30;
export const LENGTHS: readonly Length[] = [10, 20, 30];

/**
 * The suggested easy length without a plan: the last one without a pain that was not eased, and one
 * longer after "Too easy" twice in a row at that length. Never longer after a pain or a break, or while `hold` says that something limits
 * the machine.
 */
export function easyLen(
  machine: string,
  log: readonly Entry[],
  today: number,
  hold = false,
): Length {
  const all = sorted(log);
  /* an eased workout can stand in for another machine, so it says nothing about the length. One with
     a pain neither, but it still breaks the row of two */
  const own = all
    .filter(isCardio)
    .filter((e) => e.machine === machine && e.day <= today && (e.hurt || !e.eased));
  /* an empty workout is never rounded up to more than was done */
  const of = (e: { planned: number; free?: true }) =>
    e.free
      ? (LENGTHS.findLast((n) => n * 60 <= e.planned) ?? 10)
      : LENGTHS.reduce((a, b) =>
          Math.abs(b * 60 - e.planned) < Math.abs(a * 60 - e.planned) ? b : a,
        );
  /* an empty workout only makes it longer, and not when it was too hard or eased. The first one after
     a break starts anew, and that one is eased */
  let len: Length = 10;
  for (const e of all.filter(isCardio)) {
    if (e.machine !== machine || e.day > today || e.hurt || (e.eased && !e.free)) continue;
    const isBack = !!e.free && level(gap(machine, all.slice(0, all.indexOf(e)), e.day).days) >= 2;
    const counts = e.feel !== "hard" && !e.eased;
    if (!e.free) len = of(e);
    else if (isBack) len = counts || of(e) < len ? of(e) : len;
    else if (counts && of(e) > len) len = of(e);
  }
  if (hold || level(gap(machine, all, today).days)) return len;
  const two = own.slice(-2);
  const good =
    two.length === 2 &&
    two.every((e) => e.feel === "easy" && !e.hurt && e.done >= 0.8 * e.planned && of(e) === len) &&
    two[1]!.day - two[0]!.day < 10;
  return good ? LENGTHS[Math.min(LENGTHS.indexOf(len) + 1, 2)]! : len;
}
