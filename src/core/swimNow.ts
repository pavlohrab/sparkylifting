/**
 * The swim as it is shown, ported from our prototype: the plan as it is written becomes what this
 * person does today. Every swim that is shown goes through here, and nothing keeps the answer, so
 * an injury or another stage changes the open parts at once.
 */
import {
  ALLOWED,
  covers,
  type Limits,
  limitsOf,
  type StageNow,
  type StageRow,
  THROW_STEPS,
} from "./allowed";
import { type Body, type InjuryArea, partOf } from "./body";
import { EGG_HANDS_LOW, PARTS, type SwimLevel } from "./poolParts";
import { insteadOf, lacking, type Need, NEEDS, type Place, publicForm } from "./poolPlace";
import {
  type Affected,
  affected,
  loadedBy,
  poolSubstitute,
  secondsOf,
  UNKNOWN_PACE,
} from "./poolSubstitute";
import type { PoolPart, PoolPartId } from "./poolTypes";

/** The swim as it is written, and what this day changes. The numbers are places in `parts`. */
export type SwimPlan = {
  parts: PoolPart[];
  place: Place;
  noBall: boolean;
  /** Only the easy parts today. */
  easy: boolean;
  /** From this part on there is no deep corner. */
  noCornerFrom: number | null;
  /** Done as planned for the pool, also without the ball or the corner. */
  asPlanned: number[];
  /**
   * Done as planned for the body: for a place in `parts`, the `loads` of its row when the person said
   * yes to `ask`. With a load that isn't there it asks again. A stage is never set aside.
   */
  accepted: Record<number, Affected[]>;
  /** Finished, with the repeats that were done. They stay as they were swum. */
  done: Record<number, SwimRow & { repeats: number }>;
};

/** `rows` come from `rowsNow`. `pace` is the steady pace, in seconds per 100 m. */
export type Swimmer = {
  body: Body;
  comeback: StageNow | null;
  rows: StageRow[];
  level: SwimLevel;
  pace: number | null;
  poolMeters: number;
};

/**
 * `now` is null for a part that is left out, or that went into the row `joined`. `name` and `how`
 * describe `now`. Without it, `how` is empty, and `name` is the planned part or what joined. `ask` is
 * the question before Do as planned, only when an injury or a pain and nothing else closes the part.
 */
export type SwimRow = {
  planned: PoolPart;
  now: PoolPart | null;
  name: string;
  how: string;
  loads: Affected[];
  lacks: Need[];
  why: string;
  ask: string | null;
  joined: number | null;
};

const EASY: PoolPartId[] = ["easy", "backkick", "egg"];

const HANDS_LOW = "Keep your hands low.";

/** Fast, but not flat out: at a team training and in a public pool. */
const CALM: Partial<Record<PoolPartId, Record<Place, string>>> = {
  sprint: {
    team: "Start from floating, not from the wall. Swim fast, but not as fast as you can.",
    alone:
      "Start floating next to the wall. Swim fast to about 15 m, but not as fast as you can, then swim easy to the other side. Wait for a gap.",
  },
  turn: {
    team: "Swim 5 m fast, but not as fast as you can. Stop upright, turn and swim back.",
    alone:
      "Start upright with your face to the wall. Sit up for 3 seconds, turn, swim 5 m fast, but not as fast as you can, then swim easy to the other side. Wait for a gap.",
  },
};

/** With less force. */
const SOFT: Partial<Record<PoolPartId, string>> = {
  jump: "From the eggbeater, push up a little and reach up.",
  lunge: "From the eggbeater, move to one side with one easy kick. Change sides.",
  scissor: "One easy scissor kick and reach up with one hand.",
  kcorner: "From the middle, jump a little to each side.",
  khands: "Hands up, then relax.",
};

/** What to do in each of the five throwing steps. */
const THROW_HOW = [
  "Easy throws from 3 to 4 m, half your strength.",
  "Easy throws from 5 m, half your strength.",
  "Throws from 8 m. Your legs do the work.",
  "Throws from 8 to 10 m, harder, but not your hardest.",
  "Shots from 5 m. Count them.",
];

/** The most important one first, because a text names only one. */
const MISSING: [Need, string][] = [
  ["ball", "There is no ball here."],
  ["partner", "You are alone here."],
  ["goal", "There is no goal here."],
  ["board", "There is no board here."],
  ["buoy", "There is no pull buoy here."],
  ["room", "There is no room here."],
  ["deep", "You stay in the lane today."],
];

const isArm = (area: InjuryArea | null) => area === "shoulder" || area === "arm";
const isThrow = (part: PoolPartId) => PARTS[part].loads.includes("throw");
const isMedley = (part: PoolPartId) => part.startsWith("med");
const isLadderThrow = ({ part, step }: PoolPart) =>
  !!step && (part === "easythrow" || part === "shoot");

/** One row for each part of the plan. */
export function swimNow(plan: SwimPlan, state: Swimmer): SwimRow[] {
  const { parts, place, noBall, easy, noCornerFrom, asPlanned, accepted, done } = plan;
  const { body, comeback, level, pace, poolMeters } = state;
  const all = affected(body, comeback);
  const limits = limitsOf(state.rows);
  const describe = describer(all, limits, place, state);

  const formed = (part: PoolPart): PoolPart =>
    place === "alone" ? publicForm(part, poolMeters, level).part : part;
  /** A yes to throwing was given with the injury of the comeback, so only something else closes it. */
  const loadsOf = (part: PoolPart): Affected[] => {
    const loads = loadedBy(part.part, all);
    if (!isLadderThrow(part) || !comeback || !isArm(comeback.area)) return loads;
    return loads.filter((entry) => entry.hurt || !covers(comeback, entry));
  };

  const used = parts.map(({ part }) => part);
  for (const row of Object.values(done)) if (row.now) used.push(row.now.part);
  // One throwing step in a swim is enough
  let ladder = Object.values(done).some(({ now }) => now?.step)
    ? null
    : nextThrow(
        state.rows.filter(({ healed }) => healed),
        limits,
      );
  const mostThrow = nextThrow(state.rows, limits);

  const rows = parts.map((planned, i): SwimRow => {
    const finished = done[i];
    if (finished) return asSwum(finished);

    const written = formed(planned);
    // The plan can be from before a pain that took the throws a step back
    const lower = mostThrow && stepOf(written) > stepOf(mostThrow) ? mostThrow : null;
    const part = lower ?? written;
    const id = part.part;
    const row = (now: PoolPart | null, more: Partial<SwimRow> = {}): SwimRow => ({
      planned,
      now,
      ...(now ? describe(now) : { name: describe(part).name, how: "" }),
      loads: [],
      lacks: [],
      why: "",
      ask: null,
      joined: null,
      ...more,
    });
    if (easy && !EASY.includes(id)) return row(null, { why: "Only the easy parts today." });

    const kept = asPlanned.includes(i);
    const corner = noCornerFrom === null || i < noCornerFrom;
    const today = (other: PoolPartId) => lacking(other, { place, noBall, corner });
    const always = (other: PoolPartId) => lacking(other, { place, noBall: false, corner: true });
    // As planned sets aside what changed today, or else what the place never has
    const keptLacks = today(id).length === always(id).length ? [] : always(id);
    const lacks = kept ? keptLacks : today(id);
    const allLoads = loadsOf(part);
    // No throw is done anyway with an injury, also when its step is allowed and only a pain closes it
    const canAccept = !isThrow(id) || loadedBy(id, all).every(({ hurt }) => hurt);
    const said = canAccept ? (accepted[i] ?? []) : [];
    const loads = allLoads.every((load) => wasAsked(load, said)) ? [] : allLoads;
    const late = limits.late(part);
    if (!late && lacks.length === 0 && loads.length === 0) {
      return row(limits.soften(part).part, {
        loads: allLoads,
        why: lower ? nextThrows(lower) : "",
      });
    }
    const ask =
      loads.length > 0 && canAccept && !late && lacks.length === 0
        ? `This loads ${placesOf(loads)}. Do it anyway?`
        : null;

    if (late && ladder && !easy && isThrow(id)) {
      const step = ladder;
      if (loadsOf(step).length === 0 && today(step.part).length === 0) {
        ladder = null;
        return row(step, { loads, lacks, why: late });
      }
    }

    const has = kept ? always : today;
    const inLane = !NEEDS[id].includes("deep");
    const free = (other: PoolPartId): boolean =>
      !limits.late({ ...PARTS[other].usual }) &&
      (!easy || EASY.includes(other)) &&
      has(other).length === 0 &&
      (!inLane || !NEEDS[other].includes("deep"));
    const first = insteadOf(id, lacks);
    const leaveOut = (lacks.length > 0 && first.length === 0) || (easy && loads.length > 0);
    // Without the corner, kicking at the wall wins also when it is in the plan already
    const taken = lacks.includes("deep") ? used.filter((other) => other !== "wallkick") : used;
    const now = leaveOut
      ? null
      : shortEnough(part, formed, free, pace, (canBe) =>
          poolSubstitute(part, all, taken, level, canBe, first, pace),
        );
    if (now && id !== "easy") used.push(now.part);
    const why = whyOf({ id, now, loads, lacks, late, name: now ? describe(now).name : "" });
    return row(now && limits.soften(now).part, { loads: allLoads, lacks, why, ask });
  });
  return join(rows, done);
}

/** Whether the person said yes to this injury, or to a pain in all muscles that hurt there now. */
const wasAsked = ({ area, side, hurt, muscles }: Affected, said: Affected[]): boolean =>
  said.some(
    (other) =>
      other.area === area &&
      other.side === side &&
      other.hurt === hurt &&
      (!hurt || muscles.every((muscle) => other.muscles.includes(muscle))),
  );

type Free = (part: PoolPartId) => boolean;

/** The first one that `find` gives and that is short enough in its public form too. */
function shortEnough(
  part: PoolPart,
  form: (part: PoolPart) => PoolPart,
  free: Free,
  pace: number | null,
  find: (free: Free) => PoolPart | null,
): PoolPart | null {
  const tooLong = new Set<PoolPartId>();
  const canBe: Free = (other) => !tooLong.has(other) && free(other);
  for (let found = find(canBe); found; found = find(canBe)) {
    const now = noLonger(form(found), part, pace);
    if (now) return now;
    tooLong.add(found.part);
  }
  return null;
}

/** What is swum, in order. */
export function swum(rows: SwimRow[]): PoolPart[] {
  return rows.flatMap(({ now }) => (now ? [now] : []));
}

/** In stage 1 every plan becomes the same easy swim, so it has that name. */
export function swimTitle(
  rows: SwimRow[],
  name: string,
  state: Swimmer,
): { title: string; small: string | null } {
  const [first] = ALLOWED;
  const isFirst = limitsOf(state.rows).meters === first!.meters;
  const left = swum(rows);
  const isEasy = left.every(({ part }) => [...first!.parts, ...first!.legs].includes(part));
  return isFirst && left.length > 0 && isEasy
    ? { title: "Easy swim", small: name }
    : { title: name, small: null };
}

function asSwum(finished: SwimRow & { repeats: number }): SwimRow {
  const { now, repeats } = finished;
  return { ...finished, now: now && repeats > 0 ? { ...now, repeats } : null };
}

/** Which of the five throwing steps a part is, or 0. */
const stepOf = (part: PoolPart): number =>
  isLadderThrow(part)
    ? 1 +
      THROW_STEPS.findIndex(
        ({ repeats, reps }, i) =>
          part.repeats === repeats &&
          part.reps === reps &&
          (part.part === "shoot") === (i === THROW_STEPS.length - 1),
      )
    : 0;

function nextThrows(part: PoolPart): string {
  const { repeats, reps, name } = THROW_STEPS[stepOf(part) - 1]!;
  return `Your next throws are ${repeats} × ${reps} ${name}.`;
}

/**
 * The step of the throwing ladder that is next in these rows, or null. With two of them the lower
 * one counts, and a step that its stage doesn't have yet becomes the one before.
 */
function nextThrow(rows: StageRow[], limits: Limits): PoolPart | null {
  const steps = rows.filter(({ at }) => isArm(at.area) && at.throwStep > 0);
  if (steps.length === 0) return null;
  for (let step = Math.min(...steps.map(({ at }) => at.throwStep)); step > 0; step--) {
    const { repeats, reps } = THROW_STEPS[step - 1]!;
    const usual = PARTS[step === THROW_STEPS.length ? "shoot" : "easythrow"].usual;
    const part: PoolPart = { ...usual, repeats, reps, step: true };
    if (!limits.late(part)) return part;
  }
  return null;
}

/** Fewer repeats, until it isn't longer than `than` in meters and in time. Null: one is too long. */
function noLonger(part: PoolPart, than: PoolPart, pace: number | null): PoolPart | null {
  // A medley without a stroke may take a little longer, because fewer repeats take out a stroke
  if (isMedley(part.part)) return part;
  const metersOf = ({ repeats, meters = 0 }: PoolPart) => repeats * meters;
  const inMeters = !part.seconds && !than.seconds;
  const paces = pace === null ? UNKNOWN_PACE : [pace];
  for (let repeats = part.repeats; repeats > 0; repeats--) {
    const now = { ...part, repeats };
    if (inMeters && metersOf(now) > metersOf(than)) continue;
    if (paces.every((each) => secondsOf(now, each) <= secondsOf(than, each) + 0.001)) return now;
  }
  return null;
}

/** The name and the text of a part as it is done today. */
function describer(all: Affected[], limits: Limits, place: Place, state: Swimmer) {
  const handsLow =
    limits.handsLow || all.some(({ area, opened }) => isArm(area) && !opened.includes("overhead"));
  return (now: PoolPart): { name: string; how: string } => {
    const id = now.part;
    const info = PARTS[id];
    const form = place === "alone" ? publicForm(now, state.poolMeters, state.level) : info;
    const { name } = form;
    const { calm } = limits.soften(now);
    const calmHow = calm && CALM[id]?.[place];
    if (calmHow) return { name, how: calmHow };
    if (isLadderThrow(now)) {
      return { name, how: THROW_HOW[stepOf(now) - 1] ?? info.how };
    }
    // The public form adds its own sentences after the usual text
    const say = (how: string) => ({ name, how: form.how.replace(info.how, how) });
    if (handsLow && id === "egg") {
      return say(info.how.replace("Hands up makes it harder.", EGG_HANDS_LOW));
    }
    const soft = (calm && SOFT[id]) || info.how;
    if (handsLow && id === "lunge") return say(`${soft} ${HANDS_LOW}`);
    if (handsLow && id === "jump") {
      return say(`Push up ${calm ? "a little" : "as high as you can"}. ${HANDS_LOW}`);
    }
    return say(soft);
  };
}

/** Such as "your left shoulder and legs", "both shoulders" or "your back". */
function placesOf(loads: Affected[]): string {
  const injured = loads.filter(({ hurt }) => !hurt);
  const nameOf = (area: InjuryArea): string => {
    const sides = new Set(
      injured.flatMap((entry) => (entry.area === area ? (entry.side ?? []) : [])),
    );
    // Something else has no name of its own
    const name = area === "other" ? "injury" : area;
    return sides.size === 2 ? `both ${name}s` : [...sides, name].join(" ");
  };
  const names = loads.flatMap(({ area, hurt, muscles }) =>
    hurt && !injured.some((entry) => entry.area === area) ? muscles.map(partOf) : [nameOf(area)],
  );
  const places = [...new Set(names)].map((name, i) =>
    name.startsWith("both") || (i > 0 && !names[0]!.startsWith("both")) ? name : `your ${name}`,
  );
  return places.length < 2
    ? places.join("")
    : `${places.slice(0, -1).join(", ")} and ${places.at(-1)}`;
}

type Closed = Pick<SwimRow, "now" | "name" | "loads" | "lacks"> & { id: PoolPartId; late: string };

function whyOf({ id, now, name, loads, lacks, late }: Closed): string {
  const lunge = now?.part === "lunge";
  const ending = lunge
    ? " This is leg work."
    : now && isMedley(now.part)
      ? " It doesn’t count as a medley."
      : "";
  if (loads.length > 0) {
    const what = lunge ? "lunges in the water" : name.toLowerCase();
    return `It loads ${placesOf(loads)}${now ? `, so you do ${what} today` : ""}.${ending}`;
  }
  const missing = MISSING.find(([need]) => lacks.includes(need));
  const lack =
    !now && isThrow(id) && missing?.[0] === "ball" ? "Throws need a ball." : missing?.[1];
  return `${late || lack || ""}${ending}`;
}

const replaced = ({ planned, now }: SwimRow): boolean =>
  !!now && (now.part !== planned.part || now.step !== planned.step);

/**
 * A part that came in place of another one joins an earlier card of the same part. A finished card
 * takes nothing more. Easy swims and medleys stay apart, because four times 25 m aren't a medley.
 */
function join(rows: SwimRow[], done: SwimPlan["done"]): SwimRow[] {
  const joined = [...rows];
  rows.forEach((row, i) => {
    const own = row.now;
    if (!own || done[i] || isMedley(own.part)) return;
    if (own.part === "easy" || row.planned.part === "easy") return;
    const at = joined.findIndex(
      (other, j) =>
        j < i &&
        !done[j] &&
        other.planned.part !== "easy" &&
        other.now?.part === own.part &&
        other.now.step === own.step &&
        (replaced(other) || replaced(row)),
    );
    const into = joined[at];
    if (!into?.now) return;
    joined[at] = { ...into, now: together(into.now, own) };
    joined[i] = { ...row, now: null, how: "", joined: at };
  });
  return joined;
}

/** Both in one, with the shorter repeat and never more work than the two. */
function together(a: PoolPart, b: PoolPart): PoolPart {
  const both = { ...a, restSeconds: Math.max(a.restSeconds, b.restSeconds) };
  both.repeats = a.repeats + b.repeats;
  for (const unit of ["reps", "seconds", "meters"] as const) {
    const [one, other] = [a[unit], b[unit]];
    if (!one || !other || one === other) continue;
    both[unit] = Math.min(one, other);
    both.repeats = Math.floor((a.repeats * one + b.repeats * other) / both[unit]);
  }
  return both;
}
