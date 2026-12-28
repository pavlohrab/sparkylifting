/** What comes next (section 2.3): the rows are tried from the strictest one. */
import { at as item } from "../at";
import { PROGRAMS, programById } from "../programs";
import { sessionById } from "../sessions";
import type { Entry, Machine, NextKind, NextResult, Today, Track } from "../types";
import { DOING, WHY } from "../words";
import { backWeek, gap, level, MAXB, onMachine, shorter } from "./breaks";
import { idOf, isCardio, mins, sorted } from "./effort";
import { free, freeId, listOf } from "./free";
import { mini } from "./mini";
import { hasRun } from "./muscles";
import { down, last } from "./numbers";
import { area, loads, TABLE, type PainRow, worst } from "./pain";
import { good, replay, slotOf } from "./plan";
import { offerTest } from "./start";

/* the plan that follows by itself */
const NEXT: Record<string, string> = {
  "row-learn": "row-fit",
  "ellip-1": "ellip-2",
  run: "run-ext",
  runs: "run-ext",
};
const RUN_NO: PainRow[] = ["hip", "knee", "ankle", "back", "head", "other"];
const list = (value: string | string[] | undefined) => ([] as string[]).concat(value || []);

/* pain history */
function pains(log: readonly Entry[], body: Today, today: number) {
  const hurts: { area: PainRow; day: number }[] = [];
  const open: Partial<Record<PainRow, number>> = {};
  for (const e of log) {
    /* a warning sign is row 1, not a sore place */
    if (!e.hurt || e.hurt === "chest-pain" || e.hurt === "heart") continue;
    const a = area(e.hurt);
    hurts.push({ area: a, day: e.day });
    if (e.better === "gone") delete open[a];
    else open[a] ??= e.day;
  }
  for (const x of list(body.gone)) delete open[area(x)];
  for (const x of list(body.hurt)) open[area(x)] ??= today;
  return { hurts, open };
}

/** Where the person is: a week of a plan, or minutes of free workouts. */
type At = { week?: number; index?: number; id?: string; min?: number; plan?: string };
type Out = {
  kind: NextKind;
  row: number;
  why: string;
  notch: number;
  min?: number;
  cut?: boolean;
  fresh?: boolean;
};

export function next(
  track: string | Track,
  log: readonly Entry[],
  today: number,
  body: Today = {},
): NextResult {
  const t: Track =
    typeof track === "string"
      ? PROGRAMS[track]
        ? { id: track }
        : { machine: track as Machine }
      : track;
  const p = PROGRAMS[t.id || t.program || ""];
  const machine = p ? p.machine : t.machine;
  if (!machine) throw new Error("A track names a plan or a machine");
  const all = sorted(log).filter((e) => e.day <= today);
  const into = (id: string): NextResult => {
    const out = next({ id, start: 1 }, log, today, body);
    return out.over ? out : { ...out, over: true, now: id };
  };
  /* the walks lead into a plan */
  const then = t.then;
  if (
    !p &&
    then &&
    all.some(
      (e) =>
        (idOf(e) === "tread-walk-20m" && good(e)) ||
        programById(then).weeks.some((w) => w.s.includes(idOf(e))),
    )
  )
    return into(then);
  if (
    !p &&
    machine === "row" &&
    t.answer === "short" &&
    all.some((e) => idOf(e) === "row-mini-8" && good(e))
  )
    return into("row-learn");
  const planned = p ? replay(p, t.start || 1, all, t.skip) : null;
  const loose = p ? null : free(machine, all, t.t, t.skip, listOf(machine, t.answer));
  const st = (planned ?? loose)!;
  if (p && planned?.over) {
    const after = NEXT[p.id];
    const length = Math.max(...last(p.weeks).s.map((id) => sessionById(id).min));
    const out = next(
      after
        ? { id: after, start: 1, skip: planned.used, base: p.id }
        : { machine, t: length, answer: "long", skip: planned.used },
      log,
      today,
      body,
    );
    if (out.over) return out;
    const fresh = !all.slice(planned.used).some((e) => onMachine(e, machine));
    const turned = WHY.planDone(p.name, after ? programById(after).name : null);
    return {
      ...out,
      over: true,
      now: after || null,
      ...(fresh && out.kind !== "closed" ? { turned, why: turned } : {}),
    };
  }
  /* somebody who said they can do it is not held to a new machine's start */
  const known = ["long", "run30", "walk30", "min30", "km5"].includes(t.answer ?? "");
  let at: At = p && planned ? slotOf(p, planned) : { min: loose?.t };
  const own = all.filter(isCardio).filter((e) => onMachine(e, machine));
  let out: Out = { kind: st.last.kind, row: st.last.row, why: st.last.why, notch: st.notch };
  let max = st.max;
  const limit = (m: number | null | undefined) => {
    if (m) max = Math.min(max || 5, m);
  };
  const say = (row: number, kind: NextKind, why: string) => {
    out = { ...out, row, kind, why };
  };
  const g = gap(machine, all, today);
  const i = g.never ? 0 : level(g.days, body.ill);
  /* mini workouts run until ten went well */
  /* the stair plan is its own ladder. A new stair climber starts one minute on, one off */
  const answer = t.answer || (machine === "climb" && !own.length ? "short" : undefined);
  const small = p?.id === "climb-16" ? null : mini(machine, own, i, { answer, plan: !!p });
  if (small) {
    at = planned
      ? { week: planned.week, index: 0, id: small.id }
      : { id: small.id, min: sessionById(small.id).min };
    say(small.row, small.kind, small.why);
  }
  /* a new bike starts with the ride that finds the levels */
  const firstRide = !small && !p && machine === "bike" && !own.length;
  const done = (): NextResult => {
    const newest = all.at(-1);
    if (
      newest &&
      isCardio(newest) &&
      !newest.hurt &&
      !newest.eased &&
      newest.done < 0.8 * newest.planned &&
      (out.row === 10 || out.row === 11)
    )
      out = { ...out, row: 7, kind: "same", why: WHY.stoppedNothing };
    limit(body.health?.max);
    const cap = max && max < 5 ? { max } : {};
    if (small) return { ...out, ...at, min: sessionById(at.id ?? small.id).min, ...cap };
    if (firstRide && !out.cut) return { ...out, id: "bike-first", min: 15, ...cap };
    if (planned) {
      const slot = at.id ?? "";
      const s = sessionById(slot);
      const id =
        slot === "row-t3" && body.E && !offerTest("row-t3", { E: body.E }) ? "row-30" : slot;
      return {
        min: planned.short ? down(Math.max(10, s.min * 0.75)) : sessionById(id).min,
        ...at,
        id,
        ...out,
        ...cap,
        ...(planned.short ? { cut: true } : {}),
      };
    }
    const lengths = loose!;
    let min = out.min ?? lengths.t;
    if (machine === "row" && lengths.count < 4 && !known) min = Math.min(min, 20);
    return {
      ...out,
      id: min === lengths.t ? lengths.id : freeId(listOf(machine, t.answer), min),
      min,
      ...cap,
      ...(lengths.held ? { held: true } : {}),
    };
  };

  /* row 1 */
  /* doctor: true, or the day of the yes, which covers only what came before */
  const seen =
    body.doctor === true ? Infinity : typeof body.doctor === "number" ? body.doctor : -Infinity;
  const chest = all.some((e) => (e.hurt === "chest-pain" || e.hurt === "heart") && e.day > seen);
  if ((body.warning && body.doctor !== true) || chest) {
    say(1, "closed", WHY.warning);
    return done();
  }
  if (body.health && !body.health.open) {
    say(1, "closed", body.health.why);
    return done();
  }

  /* rows 3 and 2. Row 3 is read first: the third pain must not be answered with an easy workout. */
  const { hurts, open } = pains(all, body, today);
  const checked = list(body.checked).map(area);
  const rows = Object.keys(TABLE) as PainRow[];
  const thrice = rows.find(
    (a) =>
      !checked.includes(a) &&
      hurts.filter((h) => h.area === a && h.day > seen && today - h.day <= 56).length >= 3 &&
      loads(machine, a),
  );
  if (thrice) {
    say(3, "closed", WHY.thrice);
    return done();
  }
  const marked = (Object.keys(open) as PainRow[]).filter((a) => loads(machine, a));
  if (marked.length) {
    const no =
      worst(machine, marked) === "no" ||
      (machine === "run" && marked.some((a) => RUN_NO.includes(a)));
    const old = marked.some((a) => today - (open[a] ?? today) >= 7) ? WHY.week : "";
    const first = item(marked, 0);
    const sore = first === "other" ? WHY.soreIt : WHY.soreArea(first);
    say(
      2,
      no ? "closed" : "lighter",
      (no ? WHY.noWhile(DOING[machine] ?? machine) : WHY.easyUntil(sore)) + old,
    );
    if (!no) {
      limit(2);
      if (loose) {
        out.min = Math.min(20, loose.t);
        out.cut = true;
      }
    }
    return done();
  }

  /* row 4 */
  const beforeAt = at;
  const before = p ? sessionById(at.id ?? "").min : loose!.t;
  if (small) limit(MAXB[i]);
  else if (i) {
    if (p && planned) {
      planned.breakAt(today, all, body.ill);
      at = slotOf(p, planned);
      planned.short = false;
      max = null;
      out.notch = 0;
      if (p.id === "run-ext") {
        const off = t.base === "runs" ? 20 : 12;
        const w = backWeek(beforeAt.week ?? 1, i, off);
        const base = programById(t.base || "run");
        if (i >= 3 && w <= base.weeks.length)
          at = {
            plan: base.id,
            week: i === 4 ? 1 : w,
            index: 0,
            id: item(item(base.weeks, i === 4 ? 0 : w - 1).s, 0),
          };
      }
    } else {
      out.min = shorter(loose!.t, i);
      out.cut = true;
      out.notch = 0;
    }
    limit(MAXB[i]);
    say(4, i === 1 && !p ? "same" : "back", i === 4 ? WHY.longWhile : WHY.days(g.days));
  } else if (loose && g.never && !known) {
    limit(2);
    out.min = Math.min(10, loose.t);
    out.fresh = true;
  }

  /* row 5 */
  const back = hurts.filter((h) => loads(machine, h.area) && today - h.day <= 56).pop();
  if (back && !small) {
    const since = all.filter((e) => e.day > back.day);
    if (machine === "run") {
      const ran = since.some((e) => hasRun(e) && good(e));
      const walked =
        body.walked ||
        since.some(
          (e) =>
            isCardio(e) &&
            (e.machine === "tread" || e.machine === "run") &&
            !e.hurt &&
            e.done >= 1740 &&
            mins(e, (x) => x > 2) === 0,
        );
      if (!ran) {
        if (today - back.day < 2) {
          say(5, "closed", WHY.twoDays);
          return done();
        }
        if (!walked) {
          limit(2);
          say(5, "lighter", WHY.walkFirst);
          if (!p) return { ...out, id: "run-brisk", min: 30, max: 2 };
          at = { ...at, id: "run-brisk" };
          return done();
        }
        say(5, "back", WHY.weekLower);
      }
    } else {
      const n = since.filter((e) => isCardio(e) && e.machine === machine && good(e)).length;
      if (n < 2) {
        const low = Math.round(before * (n ? 0.75 : 0.5));
        /* with a break as well, the lower of the two counts once */
        const broken = i ? (p ? sessionById(at.id ?? "").min : (out.min ?? Infinity)) : Infinity;
        if (low < broken) {
          if (p) at = beforeAt;
          say(5, "back", n ? WHY.threeQuarters : WHY.half);
          return { ...done(), min: low, cut: true };
        }
      }
    }
  }

  /* the body today (4.4) */
  if (body.sore || body.notRested) {
    limit(2);
    say(6, "lighter", body.sore ? WHY.soreLegs : WHY.notRested);
  }
  return done();
}
