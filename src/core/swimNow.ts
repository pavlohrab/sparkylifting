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
import { EGG_HANDS_LOW, intensityOf, PARTS, partText, type SwimLevel } from "./poolParts";
import {
  atWall,
  inPlace,
  insteadOf,
  isHalfway,
  lacking,
  type Need,
  NEEDS,
  type Place,
  publicForm,
} from "./poolPlace";
import {
  type Affected,
  affected,
  loadedBy,
  poolSubstitute,
  secondsOf,
  UNKNOWN_PACE,
} from "./poolSubstitute";
import type { Intensity, PoolPart, PoolPartId } from "./poolTypes";
import { mostRepeats } from "./swim";
import type { NextAmounts } from "./swimNext";
import type { WayBack } from "./longBreak";
import type { PartRows } from "./poolRows";
import { breakText, shortened, waits } from "./swimBreak";

/** The swim as it is written, and what this day changes. The numbers are places in `parts`. */
export type SwimPlan = {
  /** What was said in the water to hurt. It stays also after "It is healed". */
  hurt?: { id: string; area: InjuryArea }[];
  parts: PoolPart[];
  place: Place;
  noBall: boolean;
  /** Only the light parts today. */
  easy: boolean;
  /** Parts that were taken out of the running swim. They keep their place, so no number moves. */
  removed?: number[];
  /** From this part on there is no deep corner. */
  noCornerFrom: number | null;
  /** Done as planned for the pool, also without the ball or the corner. */
  asPlanned: number[];
  /** Done as planned although a long break makes them shorter. */
  unbroken?: number[];
  /**
   * Done as planned for the body: for a place in `parts`, the `loads` of its row when the person said
   * yes to `ask`. With a load that isn't there it asks again. A stage is never set aside.
   */
  accepted: Record<number, Affected[]>;
  /** Finished, with the repeats that were done. They stay as they were swum. */
  done: Record<number, SwimRow & { repeats: number }>;
  /**
   * For each card, its `done` rows as they were with the most repeats that were ticked, with the
   * parts that joined it. What was swum can be ticked again. `swimNow` doesn't read it.
   */
  most?: Record<number, Record<number, SwimRow & { repeats: number }>>;
  /**
   * The ticked parts whose amounts the person corrected to what was swum, each as it was when it was
   * ticked. `swimNow` doesn't read it.
   */
  corrected?: Record<number, PoolPart>;
  /** The rows of the parts that were changed row by row. `swimNow` doesn't read it. */
  sets?: Record<number, PartRows>;
  /** For all sets of a part together, in seconds, where the person said it. */
  times?: Record<number, number>;
};

/** `rows` come from `rowsNow`. `pace` is the steady pace, in seconds per 100 m. */
export type Swimmer = {
  body: Body;
  comeback: StageNow | null;
  rows: StageRow[];
  level: SwimLevel;
  pace: number | null;
  poolMeters: number;
  /** On the way back after a long break. */
  back?: WayBack | null;
  /** The next amounts of the parts that were swum before. */
  next?: NextAmounts;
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
  /** A long break makes it shorter or puts something else in its place. */
  eased?: true;
};

export const EASY: PoolPartId[] = ["easy", "backkick", "egg"];

const HANDS_LOW = "Keep your hands low.";

/** Fast, but not flat out: at a team training and in a public pool. */
const CALM: Partial<Record<PoolPartId, Record<Place, string>>> = {
  sprint: {
    team: "Start from floating, not from the wall. Swim fast, but not as fast as you can.",
    alone:
      "Start floating next to the wall. Swim fast to about 15 m, but not as fast as you can, then swim slowly to the other side. Wait for a gap.",
  },
  turn: {
    team: "Swim 5 m fast, but not as fast as you can. Stop upright, turn and swim back.",
    alone:
      "Start upright with your face to the wall. Sit up for 3 seconds, turn, swim 5 m fast, but not as fast as you can, then swim slowly to the other side. Wait for a gap.",
  },
};

/** With less force. */
const SOFT: Partial<Record<PoolPartId, string>> = {
  jump: "From the eggbeater, push up a little and reach up.",
  lunge: "From the eggbeater, move to one side with one light kick. Change sides.",
  scissor: "One light scissor kick and reach up with one hand.",
  kcorner: "From the middle, jump a little to each side.",
  khands: "Hands up, then relax.",
};

/** What to do in each of the five throwing steps. */
const THROW_HOW = [
  "Light throws from 3 to 4 m, half your strength.",
  "Light throws from 5 m, half your strength.",
  "Throws from 8 m. Your legs do the work.",
  "Throws from 8 to 10 m, harder, but not your hardest.",
  "Shots from 5 m. Count them.",
];

const NO_BALL = "There is no ball here.";

/** The most important one first, because a text names only one. */
const MISSING: [Need, string][] = [
  ["ball", NO_BALL],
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

/** The same for every form of one swim. */
type Today = {
  all: Affected[];
  limits: Limits;
  describe: (part: PoolPart) => { name: string; how: string };
  /** The stage allows it in its usual form. */
  allowed: (part: PoolPartId) => boolean;
  lacksOf: (part: PoolPartId, noBall: boolean, corner: boolean) => Need[];
  /** Rows that were worked out already, by everything that can differ between two forms of the swim. */
  known: Map<string, { row: SwimRow; ladder: PoolPart | null }>;
};

/** Each answer once, because one swim asks for the same parts many times. */
function once<T>(find: (key: PoolPartId) => T): (key: PoolPartId) => T {
  const known = new Map<PoolPartId, T>();
  return (key) => {
    if (!known.has(key)) known.set(key, find(key));
    return known.get(key)!;
  };
}

/** A stage, a long break, or something injured or sore now. */
const isLimited = ({ rows, back, comeback, body }: Swimmer): boolean => {
  const { meters, holds } = limitsOf(rows);
  const isNow = ({ to }: { to: unknown }) => to === null;
  if (meters !== null || holds || back || comeback) return true;
  return body.injuries.some(isNow) || body.marks.some(isNow);
};

/**
 * One row for each part of the plan. No swim is longer than the stage allows. With a limit, a longer
 * pool has the swim of a 25 m pool in whole lengths, so its lengths never add meters.
 */
export function swimNow(plan: SwimPlan, state: Swimmer): SwimRow[] {
  const { poolMeters, level } = state;
  if (poolMeters <= 25) return rowsIn(plan, state);
  const isShort = isLimited(state);
  const rows = rowsIn(plan, isShort ? { ...state, poolMeters: 25 } : state);
  return rows.map((row, i) => {
    if (!row.now || plan.done[i]) return row;
    const now = isShort ? atWall(row.now, poolMeters, level) : row.now;
    // Nobody gets to the other side with a repeat that ends halfway
    const how = isHalfway(now, poolMeters)
      ? row.how
          .replace("to the other side", `to ${now.meters} m`)
          .replace("the whole length", `${now.meters} m`)
      : row.how;
    return { ...row, now, how };
  });
}

function rowsIn(plan: SwimPlan, state: Swimmer): SwimRow[] {
  const all = affected(state.body, state.comeback);
  const limits = limitsOf(state.rows);
  const { place } = plan;
  const lacksWith = [false, true].map((noBall) =>
    [false, true].map((corner) => once((part) => lacking(part, { place, noBall, corner }))),
  );
  const today: Today = {
    all,
    limits,
    describe: describer(all, limits, place, state),
    allowed: once((part) => !limits.late({ ...PARTS[part].usual }) && !waits(part, state.back)),
    lacksOf: (part, noBall, corner) => lacksWith[Number(noBall)]![Number(corner)]!(part),
    known: new Map(),
  };
  const seen = new Map<string, SwimRow[]>();
  const shown = (day: Day): SwimRow[] => {
    const key = `${day.noBall} ${day.noCornerFrom}`;
    const known = seen.get(key);
    if (known) return known;
    const now = { ...plan, ...day };
    const rows = keepShort(changed(now, state, today), now, state, today, shown);
    seen.set(key, rows);
    return rows;
  };
  const rows = shown({ noBall: plan.noBall, noCornerFrom: plan.noCornerFrom });
  return held(afterBreak(rows, plan, state), plan, state);
}

/**
 * Where the stage, a long break or a pain closes the fast freestyle, or takes something off this
 * part, it is done at 50%. A part that came in place of another one is never harder than that one.
 */
function held(rows: SwimRow[], plan: SwimPlan, state: Swimmer): SwimRow[] {
  const all = affected(state.body, state.comeback);
  const limits = limitsOf(state.rows);
  const { fast } = PARTS;
  const soft = plan.easy || limits.late({ ...fast.usual }) !== "" || waits("fast", state.back);
  return rows.map((row, i) => {
    const { now, planned } = row;
    if (!now || plan.done[i]) return row;
    const loaded = [planned.part, now.part, "fast" as const].some((part) =>
      loadedBy(part, all).some(({ hurt }) => hurt),
    );
    const most = Math.min(
      soft || loaded || limits.soften(now).calm || loadedBy(planned.part, all).length ? 50 : 100,
      now.part === planned.part ? 100 : intensityOf(planned),
    ) as Intensity;
    return intensityOf(now) <= most ? row : { ...row, now: { ...now, intensity: most } };
  });
}

/** The hardest that a part can be today, by the same rules as `swimNow`. */
export function mostIntensity(plan: SwimPlan, index: number, state: Swimmer): Intensity {
  const parts = plan.parts.map((part, i) =>
    i === index ? { ...part, intensity: 100 as const } : part,
  );
  const now = swimNow({ ...plan, parts }, state)[index]?.now;
  return now ? intensityOf(now) : 100;
}

/**
 * The part of a long break comes last and is taken off the written part, so a body or a stage that
 * takes more already doesn't get less for it too.
 */
function afterBreak(rows: SwimRow[], plan: SwimPlan, state: Swimmer): SwimRow[] {
  const { back, poolMeters, level } = state;
  if (!back) return rows;
  const formed = (part: PoolPart): PoolPart => inPlace(part, plan.place, poolMeters, level);
  return rows.map((row, i) => {
    const { now } = row;
    if (!now || plan.done[i] || plan.unbroken?.includes(i)) return row;
    // The warm-up and the cool-down stay
    const isEnd = i === 0 || i === rows.length - 1;
    if (isEnd && row.planned.part === "easy") return row;
    const stands = rows.filter((other, j) => j === i || other.joined === i);
    const planned = stands.map((other) => formed(other.planned));
    const short = shortened(now, planned, back.part, steadyPace(state.pace));
    if (short === now) return row;
    return { ...row, now: short, why: also(row.why, breakText(back)), eased: true };
  });
}

/** The parts as the body, the stage and the pool change them, before the whole swim gets shorter. */
function changed(plan: SwimPlan, state: Swimmer, today: Today): SwimRow[] {
  const { parts, place, noBall, easy, noCornerFrom, asPlanned, accepted, done } = plan;
  const { comeback, level, pace, poolMeters } = state;
  const { all, limits, describe, allowed } = today;

  const formed = (part: PoolPart): PoolPart => inPlace(part, place, poolMeters, level);
  /** A yes to throwing was given with the injury of the comeback, so only something else closes it. */
  const loadsOf = (part: PoolPart): Affected[] => {
    const loads = loadedBy(part.part, all);
    if (!isLadderThrow(part) || !comeback || !isArm(comeback.area)) return loads;
    return loads.filter((entry) => entry.hurt || !covers(comeback, entry));
  };

  const used = parts.flatMap(({ part }, i) => (plan.removed?.includes(i) ? [] : [part]));
  for (const row of Object.values(done)) if (row.now) used.push(row.now.part);
  // One throwing step in a swim is enough
  let ladder = Object.values(done).some(({ now }) => now?.step)
    ? null
    : nextThrow(
        state.rows.filter(({ healed }) => healed),
        limits,
      );
  const mostThrow = nextThrow(state.rows, limits);

  /** What the rows before added to the plan. */
  let added: PoolPartId[] = [];
  const rows = parts.map((part, i): SwimRow => {
    const finished = done[i];
    if (finished) return asSwum(finished);
    if (plan.removed?.includes(i)) {
      const gone = { planned: part, now: null, name: describe(part).name, how: "" };
      return { ...gone, loads: [], lacks: [], why: "", ask: null, joined: null };
    }
    const corner = noCornerFrom === null || i < noCornerFrom;
    const key = `${i} ${noBall} ${corner} ${!!ladder} ${added.join(" ")}`;
    const known = today.known.get(key) ?? { row: rowOf(part, i), ladder };
    today.known.set(key, known);
    ladder = known.ladder;
    const { now } = known.row;
    if (now && part.part !== "easy" && replaced(known.row) && !now.step) {
      if (!used.includes(now.part)) added = [...added, now.part].sort();
      used.push(now.part);
    }
    return known.row;
  });
  return join(rows, done);

  function rowOf(planned: PoolPart, i: number): SwimRow {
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
    if (easy && !EASY.includes(id)) return row(null, { why: "Only the light parts today." });

    const kept = asPlanned.includes(i);
    const corner = noCornerFrom === null || i < noCornerFrom;
    const lacksOf = (other: PoolPartId) => today.lacksOf(other, noBall, corner);
    const always = (other: PoolPartId) => today.lacksOf(other, false, true);
    // As planned sets aside what changed today, or else what the place never has
    const keptLacks = lacksOf(id).length === always(id).length ? [] : always(id);
    const lacks = kept ? keptLacks : lacksOf(id);
    const allLoads = loadsOf(part);
    // No throw is done anyway with an injury, also when its step is allowed and only a pain closes it
    const canAccept = !isThrow(id) || loadedBy(id, all).every(({ hurt }) => hurt);
    const said = canAccept ? (accepted[i] ?? []) : [];
    const loads = allLoads.every((load) => wasAsked(load, said)) ? [] : allLoads;
    const isWaiting = !plan.unbroken?.includes(i) && waits(id, state.back);
    const late = limits.late(part) || (isWaiting ? breakText(state.back!) : "");
    const eased = isWaiting && !limits.late(part) ? { eased: true as const } : {};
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
      const open = loadsOf(step).length === 0 && !waits(step.part, state.back);
      if (open && lacksOf(step.part).length === 0) {
        ladder = null;
        return row(step, { loads, lacks, why: late, ...eased });
      }
    }

    const has = kept ? always : lacksOf;
    const inLane = !NEEDS[id].includes("deep");
    const free = (other: PoolPartId): boolean =>
      allowed(other) &&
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
    const why = whyOf({
      ...{ id, now, loads, lacks, late },
      name: now ? describe(now).name : "",
      planned: describe(part).name,
    });
    return row(now && limits.soften(now).part, { loads: allLoads, lacks, why, ask, ...eased });
  }
}

/** Whether the person said yes to this injury, or to each pain that there is in this area now. */
const wasAsked = ({ id, area, side, hurt, marks }: Affected, said: Affected[]): boolean =>
  said.some(
    (other) =>
      other.id === id &&
      other.area === area &&
      other.side === side &&
      other.hurt === hurt &&
      (!hurt || (marks ?? []).every((mark) => other.marks?.includes(mark))),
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

/** In the middle when nobody knows the pace. */
export const steadyPace = (pace: number | null): number =>
  pace ?? UNKNOWN_PACE.reduce((sum, each) => sum + each, 0) / UNKNOWN_PACE.length;

/** The meters of these parts. What is swum by time is an estimate from the pace. */
export function metersSwum(
  parts: PoolPart[],
  pace: number | null,
): { meters: number; isAbout: boolean } {
  const known = parts.reduce((sum, { repeats, meters = 0 }) => sum + repeats * meters, 0);
  const steady = steadyPace(pace);
  const all = parts.reduce((sum, part) => sum + metersOf(part, steady), 0);
  if (all <= known) return { meters: known, isAbout: false };
  return { meters: Math.round(all / 50) * 50, isAbout: true };
}

/** The meters and the time of what is swum, with the rests. */
export function swimSize(
  rows: SwimRow[],
  pace: number | null,
): { meters: number; isAbout: boolean; minutes: number } {
  const parts = swum(rows);
  return { ...metersSwum(parts, pace), minutes: minutesOf(parts, pace) };
}

/** With the rests, and at least 1. */
export function minutesOf(parts: PoolPart[], pace: number | null): number {
  const steady = steadyPace(pace);
  const seconds = parts.map((part) => secondsOf(part, steady) + part.repeats * part.restSeconds);
  return Math.max(1, Math.round(seconds.reduce((sum, each) => sum + each, 0) / 60));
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
    ? { title: "Light swim", small: name }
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
  const known = new Map<PoolPartId, { name: string; how: string }>();
  const describe = (now: PoolPart): { name: string; how: string } => {
    const id = now.part;
    const info = partText(now);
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
  return (now: PoolPart) => {
    // Only a throwing step and the hard minutes have more than one text
    const isOne = !now.step && now.part !== "four";
    const text = (isOne && known.get(now.part)) || describe(now);
    if (isOne) known.set(now.part, text);
    return text;
  };
}

/** Such as "your left shoulder and legs", "both shoulders" or "your back". */
export function placesOf(loads: Affected[]): string {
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

type Closed = Pick<SwimRow, "now" | "name" | "loads" | "lacks"> & {
  id: PoolPartId;
  late: string;
  /** The name of the part that was planned. */
  planned: string;
};

function whyOf({ id, now, name, planned, loads, lacks, late }: Closed): string {
  const lunge = now?.part === "lunge";
  const ending = lunge
    ? " This is leg work."
    : now && isMedley(now.part)
      ? " It doesn’t count as a medley."
      : "";
  // A pain only says that it is lighter. An injury, and a part that is left out, say why
  if (now && loads.length > 0 && loads.every(({ hurt }) => hurt)) return `Lighter today.${ending}`;
  if (loads.length > 0) {
    const what = lunge ? "lunges in the water" : name.toLowerCase();
    // The card has the name of the new part, so the sentence says which one it came for
    if (now && now.part !== id) {
      const first = what[0]!.toUpperCase() + what.slice(1);
      return `${first} instead of ${planned.toLowerCase()}, to spare ${placesOf(loads)}.${ending}`;
    }
    return `It loads ${placesOf(loads)}${now ? `, so you do ${what} today` : ""}.${ending}`;
  }
  const missing = missingText(lacks);
  const lack = !now && isThrow(id) && missing === NO_BALL ? "Throws need a ball." : missing;
  return ending ? sentence(late || lack) + ending : late || lack;
}

const missingText = (lacks: Need[]): string =>
  MISSING.find(([need]) => lacks.includes(need))?.[1] ?? "";

const sentence = (text: string) => text.replace(/\. .*/, ".");

/** Two reasons on one card, with one sentence of each. */
const also = (first: string, second: string): string => {
  if (!first || first.includes(second)) return first || second;
  return `${sentence(first)} ${sentence(second)}`;
};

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
    const both = together(into.now, own);
    const most = mostRepeats(own.part);
    const why = `The rest is left out, because ${most} times is the most for one part.`;
    joined[at] =
      both.repeats > most
        ? { ...into, now: { ...both, repeats: most }, why: also(into.why, why) }
        : { ...into, now: both };
    joined[i] = { ...row, now: null, how: "", joined: at };
  });
  return joined;
}

/** Both in one, with the shorter repeat and never more work than the two. */
function together(a: PoolPart, b: PoolPart): PoolPart {
  const both = { ...a, restSeconds: Math.max(a.restSeconds, b.restSeconds) };
  both.repeats = a.repeats + b.repeats;
  if (intensityOf(b) < intensityOf(a)) both.intensity = intensityOf(b);
  for (const unit of ["reps", "seconds", "meters"] as const) {
    const [one, other] = [a[unit], b[unit]];
    if (!one || !other || one === other) continue;
    both[unit] = Math.min(one, other);
    both.repeats = Math.floor((a.repeats * one + b.repeats * other) / both[unit]);
  }
  return both;
}

/** What can be missing from one moment of the day to the next. */
type Day = Pick<SwimPlan, "noBall" | "noCornerFrom">;

/** Without the corner a swim gets at most this much longer. */
const LONGER = 50;

/** These have seconds, but aren't done in one place. The number is the part of them that is swum. */
const MOVES: Partial<Record<PoolPartId, number>> = {
  four: 1,
  counter: 1,
  turn: 0.5,
  driveshot: 0.5,
  longpass: 0.5,
};

/** The seconds in one place. Parts that go by repeats, such as jumps, don't count. */
const heldFor = ({ part, repeats, seconds = 0, reps }: PoolPart): number =>
  reps || MOVES[part] ? 0 : repeats * seconds;

/** Seconds are as far as this person swims in them, and without a known pace as a fast one. */
function metersOf({ part, repeats, meters = 0, seconds }: PoolPart, pace: number | null): number {
  const swims = MOVES[part];
  if (!swims || !seconds) return repeats * meters;
  const each = (pace ?? Math.min(...UNKNOWN_PACE)) + PARTS[part].pace;
  return (repeats * seconds * swims * 100) / each;
}

const sumOf = (rows: SwimRow[], of: (part: PoolPart) => number): number =>
  rows.reduce((total, { now }) => (now ? total + of(now) : total), 0);

/** One repeat less, or a shorter distance when there is only one. Null: it is the shortest already. */
function less(part: PoolPart, poolMeters: number): PoolPart | null {
  const { repeats, meters = 0, seconds } = part;
  if (repeats > 1) return { ...part, repeats: repeats - 1 };
  if (seconds || meters <= poolMeters || isMedley(part.part)) return null;
  return { ...part, meters: Math.max(poolMeters, meters - poolMeters) };
}

/**
 * The whole swim keeps to the holds and the meters of the stage, and gets hardly longer without the
 * corner or the ball. `shown` gives the same swim on another day. Finished parts count and stay.
 */
function keepShort(
  given: SwimRow[],
  { done, noBall, noCornerFrom, asPlanned }: SwimPlan,
  { body, rows: stages, pace, poolMeters }: Swimmer,
  { limits, describe }: Today,
  shown: (day: Day) => SwimRow[],
): SwimRow[] {
  const rows = [...given];
  /** Why a part got shorter. */
  const cuts = new Map<number, string>();
  const open = rows.flatMap((_, i) => (done[i] ? [] : [i]));
  const sum = (of: (part: PoolPart) => number) => sumOf(rows, of);
  const far = (part: PoolPart) => metersOf(part, pace);
  const value = (i: number, of: (part: PoolPart) => number): number => {
    const now = rows[i]?.now;
    return now ? of(now) : 0;
  };
  const longest = (list: number[], of: (part: PoolPart) => number): number | undefined =>
    [...list].sort((a, b) => value(b, of) - value(a, of))[0];
  const change = (i: number, now: PoolPart, why: string): void => {
    rows[i] = { ...rows[i]!, now };
    if (why) cuts.set(i, why);
  };
  /** The parts that joined this one are left out with it. */
  const leaveOut = (i: number, why: string): void => {
    cuts.delete(i);
    rows.forEach((row, j) => {
      if (done[j] || (j !== i && row.joined !== i)) return;
      const { name } = describe(row.planned);
      rows[j] = { ...row, now: null, name, how: "", why, ask: null, joined: null };
    });
  };

  function shortenHolds(most: NonNullable<Limits["holds"]>, why: string): void {
    const over = () => sum(heldFor) > most.repeats * most.seconds;
    const held = open.filter((i) => value(i, heldFor) > 0);
    for (const i of held) {
      const now = rows[i]!.now!;
      const { repeats, seconds = 0 } = now;
      if (seconds <= most.seconds && repeats <= most.repeats) continue;
      const each = Math.min(seconds, most.seconds);
      const times = Math.min(most.repeats, Math.floor((repeats * seconds) / each));
      change(i, { ...now, seconds: each, repeats: times }, why);
    }
    while (over()) {
      const i = longest(
        held.filter((j) => rows[j]!.now!.repeats > 1),
        heldFor,
      );
      if (i === undefined) break;
      const now = rows[i]!.now!;
      change(i, { ...now, repeats: now.repeats - 1 }, why);
    }
    for (const i of held.reverse()) if (over()) leaveOut(i, why);
  }

  /**
   * The longest one first, until the swim has at most `most` meters or nothing can get shorter.
   * `least`: the meters that a part keeps.
   */
  function shorten(
    list: number[],
    most: number,
    why: string,
    repeatsFirst = false,
    least: (i: number) => number = () => 0,
  ): void {
    let total = sum(far);
    type Step = { i: number; now: PoolPart; meters: number; next: PoolPart; left: number };
    const stepOn = (i: number, now: PoolPart, meters: number): Step[] => {
      const next = less(now, poolMeters);
      const left = next ? far(next) : 0;
      return next && left >= least(i) ? [{ i, now, meters, next, left }] : [];
    };
    const can = list.flatMap((i) => {
      const { now } = rows[i]!;
      return now ? stepOn(i, now, far(now)) : [];
    });
    const isBefore = (a: Step, b: Step): boolean => {
      const [one, other] = [a.now.repeats > 1, b.now.repeats > 1];
      return repeatsFirst && one !== other ? one : a.meters > b.meters;
    };
    while (total > most && can.length > 0) {
      const at = can.reduce((best, step, j) => (isBefore(step, can[best]!) ? j : best), 0);
      const { i, meters, next, left } = can[at]!;
      total += left - meters;
      change(i, next, why);
      can.splice(at, 1, ...stepOn(i, next, left));
    }
  }

  function shortenMeters(most: number, why: string): void {
    const there = rows.flatMap(({ now }, i) => (now ? [i] : []));
    const isEnd = (i: number) =>
      (i === there[0] || i === there.at(-1)) && rows[i]!.now!.part === "easy";
    const isDrill = (i: number) => PARTS[rows[i]!.now!.part].fixed;
    const left = there.filter((i) => !done[i] && value(i, far) > 0);
    const [ends, middle] = [left.filter(isEnd), left.filter((i) => !isEnd(i))];
    const drop = (list: number[]) => {
      let total = sum(far);
      for (const i of [...list].reverse()) {
        if (total <= most) return;
        total -= value(i, far);
        leaveOut(i, why);
      }
    };
    const sets = [middle.filter((i) => !isDrill(i)), middle.filter(isDrill)];
    for (const set of sets) shorten(set, most, why);
    for (const set of sets) drop(set);
    shorten(ends, most, why);
    drop(ends);
  }

  const goneText = missingText(noCornerFrom === null ? ["ball"] : ["deep"]);

  /** The most meters for a swim that lacks the corner or the ball today. */
  function keepAsLong(most: number): number {
    const gone: Need[] = noBall ? ["deep", "ball"] : ["deep"];
    const lacksToday = (row: SwimRow) => row.lacks.some((need) => gone.includes(need));
    const isSame = asPlanned.length === 0 && !open.some((i) => lacksToday(rows[i]!));
    if ((!noBall && noCornerFrom === null) || isSame) return most;

    // Something sore, hurt or injured, now or not long ago, gets no longer swim at all
    const care =
      stages.some(({ at }) => at.area !== null) ||
      body.marks.length > 0 ||
      body.injuries.length > 0;
    const extra = care ? 0 : LONGER;
    const farOn = (day: Day) => sumOf(shown(day), far);
    // It doesn't matter in which order the ball and the corner went
    const before: Day[] = noBall ? [{ noBall: false, noCornerFrom }] : [];
    if (noCornerFrom !== null) before.push({ noBall, noCornerFrom: null });
    const longestSwim = Math.min(most, ...before.map((day) => farOn(day) + extra));
    const goal = Math.min(longestSwim, farOn({ noBall: false, noCornerFrom: null }) + extra);

    const came = open.filter(
      (i) => value(i, far) > 0 && (replaced(rows[i]!) || rows.some(({ joined }) => joined === i)),
    );
    const instead = came.filter((i) =>
      rows.some((row, j) => (row.joined ?? j) === i && lacksToday(row)),
    );
    /** What was in the plan already, when other parts joined it. */
    const planned = (i: number) =>
      rows.reduce(
        (total, row, j) =>
          (row.joined ?? j) === i && row.planned.part === rows[i]!.now?.part
            ? total + far(row.planned)
            : total,
        0,
      );
    const cut = (list: number[], least: (i: number) => number): void => {
      shorten(list, goal, "", true, least);
      // Something always stays: the shortest part goes that is enough, or else the longest one
      for (let total = sum(far); total > longestSwim && swum(rows).length > 1; total = sum(far)) {
        const left = list
          .filter((i) => rows[i]!.now && least(i) === 0)
          .sort((a, b) => value(a, far) - value(b, far));
        const i = left.find((j) => total - value(j, far) <= longestSwim) ?? left.at(-1);
        if (i === undefined) return;
        leaveOut(i, missingText(gone.filter((need) => rows[i]!.lacks.includes(need))) || goneText);
      }
    };
    cut(instead, planned);
    if (!care) return most;
    cut(came, () => 0);
    return longestSwim;
  }

  if (limits.holds) shortenHolds(limits.holds, limits.cutHolds);
  const most = limits.meters ?? Infinity;
  const mostToday = keepAsLong(most);
  shortenMeters(mostToday, mostToday < most ? goneText : limits.cutMeters);
  return rows.map((row, i) => {
    const cut = cuts.get(i);
    return cut ? { ...row, why: also(row.why, cut) } : row;
  });
}
