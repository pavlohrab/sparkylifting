/** What comes next (section 2.3): the rows are tried from the strictest one. */
import { at as item } from "../at";
import { isDistance } from "../distance/plans";
import { PROGRAMS, programById } from "../programs";
import { sessionById } from "../sessions";
import type { Entry, Machine, NextKind, NextResult, Today, Track } from "../types";
import { DOING, WHY } from "../words";
import { backWeek, gap, level, MAXB, onMachine, shorter } from "./breaks";
import { isCardio, mins, sorted } from "./effort";
import { free, freeId } from "./free";
import { standing } from "./length";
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
  one?: boolean;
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
  const planned = p ? replay(p, t.start || 1, all, t.skip) : null;
  const loose = p ? null : free(machine, all, t.t, t.skip);
  /* the length that the app stands at, see length.ts */
  const minutes = (log: readonly Entry[]) =>
    t.asked ? standing(machine, log, today).held : free(machine, log, t.t, t.skip).t;
  if (loose && t.asked) {
    loose.t = minutes(all);
    loose.id = freeId(machine, loose.t);
    const { light, isHard } = standing(machine, all, today);
    loose.notch = light ? -1 : 0;
    if (isHard && loose.last.kind !== "lighter")
      loose.last = { row: 8, kind: "down", why: WHY.sameLengthLighter };
    else if (!isHard && loose.last.row === 8)
      loose.last = { row: 11, kind: "same", why: WHY.sameAsLast };
  }
  const st = (planned ?? loose)!;
  if (p && planned?.over) {
    const after = NEXT[p.id];
    const length = Math.max(...last(p.weeks).s.map((id) => sessionById(id).min));
    const out = next(
      after
        ? { id: after, start: 1, skip: planned.used, base: p.id }
        : { machine, t: length, skip: planned.used },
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
  if (p && planned && isDistance(p.id) && planned.lay(all, today)) planned.breakAt(today, all);
  let at: At = p && planned ? slotOf(p, planned) : { min: loose?.t };
  const own = all.filter(isCardio).filter((e) => onMachine(e, machine));
  let out: Out = { kind: st.last.kind, row: st.last.row, why: st.last.why, notch: st.notch };
  let max = st.max;
  /* "this one hurt" of free workouts is about the last one. Kept, it would hold the machine */
  if (loose && machine !== "run" && out.row === 2 && !own.at(-1)?.hurt)
    out = { ...out, row: 11, kind: "go", why: WHY.sameAsLast };
  const limit = (m: number | null | undefined) => {
    if (m) max = Math.min(max || 5, m);
  };
  const say = (row: number, kind: NextKind, why: string) => {
    out = { ...out, row, kind, why };
  };
  const g = gap(machine, all, today);
  const i = g.never ? 0 : level(g.days, body.ill);
  /* `gap` counts a long break of a machine as at least 56 or 21 days. The sentence says the real one */
  const off = today - (own.at(-1)?.day ?? today);
  const away = off >= 28 ? off : g.days;
  const done = (): NextResult => {
    const newest = all.at(-1);
    /* after the first ride of all, "Same as last time" says nothing */
    if (own.length === 1 && /-(first|find)$/.test(own[0]?.id ?? "") && out.why === WHY.sameAsLast)
      out = { ...out, why: "" };
    if (
      newest &&
      isCardio(newest) &&
      !newest.hurt &&
      !newest.eased &&
      newest.done < 0.8 * newest.planned &&
      (out.row === 10 || out.row === 11)
    )
      out = { ...out, row: 7, kind: "same", why: WHY.stoppedNothing };
    const cap = max && max < 5 ? { max } : {};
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
    if (machine === "row" && lengths.count < 4) min = Math.min(min, 20);
    return {
      ...out,
      id: min === lengths.t ? lengths.id : freeId(machine, min),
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
    const first = item(marked, 0);
    const sore = first === "other" ? WHY.soreIt : WHY.soreArea(first);
    say(
      2,
      no ? "closed" : "lighter",
      no ? WHY.noWhile(DOING[machine] ?? machine) : WHY.easyUntil(sore),
    );
    if (!no) {
      limit(2);
      if (loose) {
        /* nor longer than the one that hurt, nor than after a break */
        const sore = t.asked ? own.findLast((e) => e.hurt) : undefined;
        out.min = Math.min(20, loose.t, sore ? sore.planned / 60 : Infinity);
        if (t.asked) out.min = Math.min(out.min, shorter(loose.t, i));
        out.cut = true;
      }
    }
    return done();
  }

  /* row 4 */
  const beforeAt = at;
  const before = p ? sessionById(at.id ?? "").min : loose!.t;
  if (i) {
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
    /* the machine is new again: a picked workout of a plan is 10 minutes too (6-rules 2.4) */
    if (p && ["bike", "ellip", "row"].includes(machine) && i === 4) {
      out.min = 10;
      out.cut = true;
    }
    /* 10 to 20 days: one interval comes off a workout that was picked, see dropOne */
    if (i === 1) out.one = true;
    limit(MAXB[i]);
    say(4, i === 1 && !p ? "same" : "back", i === 4 ? WHY.longWhile : WHY.days(g.days, away));
  } else if (loose && g.never) {
    limit(2);
    out.min = Math.min(10, loose.t);
    out.fresh = true;
  }

  /* row 5. What healed counts as a pain on the day it healed, and the later one counts */
  const ended = (body.healed ?? []).map((h) => ({ area: area(h.area), day: h.day }));
  const back = [...hurts, ...ended]
    .filter((h) => loads(machine, h.area) && today >= h.day && today - h.day <= 56)
    .sort((a, b) => a.day - b.day)
    .pop();
  if (back) {
    /* an empty workout is no step of the way back: nobody saw how light it was */
    const since = all.filter((e) => e.day > back.day && !(isCardio(e) && e.free));
    const isFirst = !all.some((e) => e.day > back.day && isCardio(e) && onMachine(e, machine));
    const after = !isFirst
      ? WHY.stillAfter
      : hurts.includes(back)
        ? WHY.afterPain
        : WHY.healed(back.area);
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
        say(5, "back", WHY.weekLower(after));
      }
    } else {
      const empties = all.some((e) => isCardio(e) && e.free);
      /* nor does it make the way back longer */
      const base = p || !empties ? before : minutes(all.filter((e) => !(isCardio(e) && e.free)));
      const n = since.filter((e) => isCardio(e) && e.machine === machine && good(e)).length;
      if (n < 2) {
        const part = Math.round(base * (n ? 0.75 : 0.5));
        /* what healed never makes it longer than it is without */
        const low = hurts.includes(back) ? part : Math.min(part, done().min ?? part);
        /* with a break as well, the lower of the two counts once */
        const broken = i ? (p ? sessionById(at.id ?? "").min : (out.min ?? Infinity)) : Infinity;
        if (low < broken) {
          if (p) at = beforeAt;
          say(5, "back", (n ? WHY.threeQuarters : WHY.half)(after));
          return { ...done(), min: low, cut: true, one: false };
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
