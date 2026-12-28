/**
 * The way back into the pool after an injury or a long break, ported from our prototype: five
 * stages, and good swims without pain move a person on. After a shoulder or an arm, throwing has five
 * steps of its own. What a stage allows is in `allowed.ts`.
 */
import {
  afterThrows,
  DAYS_PER_STEP,
  isArm,
  type Ladder,
  type Stage,
  type StageNow,
  THROW_STEPS,
} from "./allowed";
import { dayBefore } from "./body";
import { PARTS, type SwimLevel } from "./poolParts";
import type { PoolPart, PoolPartId } from "./poolTypes";
import type { SwimResult } from "./swim";

/** `finished`: this swim completed its stage. */
export type Counted = { swimId: string; day: string; stage: Stage; finished: boolean };

/** A swim that counted for a throwing step. `finished`: it gave the next one. */
export type Thrown = { swimId: string; day: string; step: Ladder["throwStep"]; finished: boolean };

export type Comeback = StageNow & {
  id: string;
  /** null after a long break. */
  injuryId: string | null;
  /**
   * The good swims since the last time the stage was changed by hand, the oldest first. When a
   * stage is taken back, the ones after it go too, and a pain keeps only the stages before this one.
   */
  counted: Counted[];
  /** The good throwing days, the oldest first. A pain keeps only those of the steps before this one. */
  thrown: Thrown[];
  /** The first day you can swim again. It stays when that day is over. */
  restUntil: string | null;
  /** The swim whose next day we haven't asked about. */
  lastSwim: { swimId: string; day: string } | null;
  /** The day the injured place was sore. Every swim of that day is the easy one. */
  soreOn: string | null;
  /** The throwing step of the last day with a swim, or null when nothing was thrown. */
  threwLast: number | null;
  /** Half of stage 1, after a pain in it. */
  half: boolean;
};

export type ComebackSwim = SwimResult & {
  swimId: string;
  /** A part with throws was done, at least in part. */
  threw: boolean;
  finished: boolean;
  /** The stage was changed during the swim. */
  stageMoved: boolean;
};

export type BeforeSwim =
  { kind: "ask-day-after" } | { kind: "rest"; until: string } | { kind: "swim" };

/** Days without swimming, with the day itself. */
const REST_AFTER_PAIN = 3;
const REST_AFTER_SORE = 1;

const LAST: Stage = 5;

/** No throw comes before this stage, also after a yes. */
const THROWS_FROM: Stage = 4;
/** Shots wait for the last stage. */
const TOP_BEFORE_LAST = 4;

/** Each repeat has `each` meters, or seconds when the part goes by time. */
function dose(part: PoolPartId, repeats: number, each: number, restSeconds: number): PoolPart {
  const { usual } = PARTS[part];
  return { ...usual, repeats, [usual.seconds ? "seconds" : "meters"]: each, restSeconds };
}

/** Written for a team training. The pool and the injury change it when the swim is shown. */
const WRITTEN: Record<Stage, PoolPart[]> = {
  1: [
    dose("easy", 4, 25, 30),
    dose("backkick", 2, 25, 40),
    dose("egg", 4, 15, 30),
    dose("easy", 2, 25, 30),
  ],
  2: [
    dose("easy", 2, 50, 30),
    dose("backkick", 2, 25, 30),
    dose("egg", 4, 20, 30),
    dose("steady", 2, 50, 30),
    dose("easy", 1, 50, 30),
  ],
  3: [
    dose("easy", 4, 50, 20),
    dose("steady", 3, 25, 45),
    dose("backkick", 3, 25, 40),
    { part: "eggmove", repeats: 4, seconds: 20, restSeconds: 30 },
    dose("egg", 5, 20, 30),
    dose("easy", 2, 50, 20),
  ],
  4: [
    dose("easy", 4, 50, 20),
    { ...PARTS.jump.usual, repeats: 3, reps: 3 },
    dose("sprint", 4, 15, 45),
    dose("turn", 4, 20, 40),
    { ...PARTS.easythrow.usual, repeats: 3, reps: 10 },
    dose("easy", 2, 50, 20),
  ],
  5: [
    dose("easy", 4, 50, 20),
    dose("press", 4, 20, 40),
    { ...PARTS.shoot.usual, repeats: 3 },
    dose("repeat", 6, 20, 30),
    dose("counter", 2, 180, 180),
    dose("easy", 2, 50, 20),
  ],
};

/** The good swims in this stage. */
export function goodSwims({ counted, stage }: Comeback): number {
  const from = counted.map(({ finished }) => finished).lastIndexOf(true) + 1;
  return counted.slice(from).filter((swim) => swim.stage === stage).length;
}

/** How many good swims a stage takes. */
export const needed = ({ slowly }: Comeback): 4 | 5 => (slowly ? 5 : 4);

/** The stage as it is written, before the injury and the pool change it. */
export function comebackParts(c: Comeback, level: SwimLevel): PoolPart[] {
  const { stage, half } = c;
  return withThrows(c, WRITTEN[stage]).map((part) => {
    const fitted = shortRepeats(part, level);
    return half ? { ...fitted, repeats: Math.ceil(fitted.repeats / 2) } : fitted;
  });
}

/** A shoulder or an arm throws only its step, before the last easy swim. */
function withThrows(c: Comeback, parts: PoolPart[]): PoolPart[] {
  if (!isArm(c.area)) return parts;
  const others = parts.filter(({ part }) => part !== "easythrow" && part !== "shoot");
  const step = throwStepNow(c);
  if (step === 0 || c.stage < THROWS_FROM) return others;
  const { repeats, reps } = THROW_STEPS[step - 1]!;
  const { usual } = PARTS[step === THROW_STEPS.length ? "shoot" : "easythrow"];
  return [...others.slice(0, -1), { ...usual, repeats, reps, step: true }, ...others.slice(-1)];
}

/**
 * The step for today: at most 4 before stage 5. It is there from the yes on, and before stage 4
 * nothing is thrown yet.
 */
export const throwStepNow = (c: Comeback): Ladder["throwStep"] =>
  c.stage < LAST && c.throwStep > TOP_BEFORE_LAST ? TOP_BEFORE_LAST : c.throwStep;

/** `yes`: a doctor or physiotherapist said yes to throwing. Nothing else starts the steps. */
export function startThrowing(c: Comeback, yes: boolean, today: string): Comeback {
  if (!yes || !isArm(c.area) || c.throwStep > 0 || isResting(c, today)) return c;
  return { ...c, throwStep: 1, goodThrowDays: 0, thrown: [] };
}

/** The next yes starts at step 1 again. */
export function stopThrowing(c: Comeback): Comeback {
  return { ...c, throwStep: 0, goodThrowDays: 0, thrown: [] };
}

/**
 * No repeat is longer than half of what the person can swim, and the meters stay the same.
 * `fitToLevel` is for the usual dose of a part and would make the short swims of a stage even shorter.
 */
function shortRepeats(part: PoolPart, level: SwimLevel): PoolPart {
  const { repeats, meters } = part;
  const longest = level <= 50 ? 25 : level / 2;
  if (!meters || meters <= longest) return { ...part };
  const restSeconds = Math.max(part.restSeconds, longest === 25 ? 30 : 20);
  return {
    ...part,
    repeats: Math.floor((repeats * meters) / longest),
    meters: longest,
    restSeconds,
  };
}

/**
 * The level for `swimNow` in a swim of the comeback. What comes in place of a part that is closed
 * is made for this level, so a strong swimmer gets no more than the stage has.
 */
export function comebackLevel({ stage }: Comeback, level: SwimLevel): SwimLevel {
  const most = stage === 1 ? 50 : 100;
  return level > most ? most : level;
}

/** What comes before the swim. After a long break there is no injured place to ask about. */
export function beforeSwim(c: Comeback, today: string): BeforeSwim {
  if (c.area !== null && c.lastSwim && c.lastSwim.day < today) return { kind: "ask-day-after" };
  if (c.restUntil !== null && today < c.restUntil) return { kind: "rest", until: c.restUntil };
  return { kind: "swim" };
}

/** What a saved swim does to the comeback. A pain counts in every swim, also in an easy one. */
export function afterSwim(c: Comeback, swim: ComebackSwim, today: string): Comeback {
  const { swimId } = swim;
  const second = c.lastSwim?.day === today || c.counted.some(({ day }) => day === today);
  const earlier = c.lastSwim?.day === today ? c.threwLast : null;
  const next: Comeback = {
    ...c,
    lastSwim: { swimId, day: today },
    threwLast: swim.threw && c.throwStep > 0 ? throwStepNow(c) : earlier,
  };
  if (swim.hurt !== null) {
    const stage = stageBy(c.stage, -1);
    return {
      ...next,
      ...throwsAfterPain(c, next.threwLast),
      stage,
      counted: c.counted.filter((counted) => counted.stage < stage),
      restUntil: restFor(c, REST_AFTER_PAIN, today),
      half: c.stage === 1,
    };
  }
  const good = swim.finished && swim.feel !== "hard" && !swim.stageMoved && !isResting(c, today);
  if (swim.threw) Object.assign(next, throwsAfter(c, swim, good && earlier === null, today));
  if (!good || second) return next;

  const finished = goodSwims(c) + 1 >= needed(c);
  return {
    ...next,
    stage: finished ? stageBy(c.stage, 1) : c.stage,
    counted: [...c.counted, { swimId, day: today, stage: c.stage, finished }],
    half: false,
  };
}

const isResting = ({ soreOn, restUntil }: Comeback, today: string): boolean =>
  soreOn === today || (restUntil !== null && today < restUntil);

type Throwing = Pick<Comeback, "throwStep" | "goodThrowDays" | "thrown">;

/** The throwing steps after a swim with throws and without pain. */
function throwsAfter(c: Comeback, swim: ComebackSwim, good: boolean, today: string): Throwing {
  const { throwStep, goodThrowDays, thrown } = c;
  if (throwStep === 0) return { throwStep, goodThrowDays, thrown };
  const step = throwStepNow(c);
  const hard = swim.feel === "hard";
  const counts = good && c.stage >= THROWS_FROM && !thrown.some(({ day }) => day === today);
  const top = c.stage === LAST ? 5 : TOP_BEFORE_LAST;
  const next = afterThrows(c, step, { hurt: false, hard }, counts, top);
  if (hard) return { ...next, thrown: thrownBefore(c, next) };
  // Good throws of a lower step than the one that was reached change nothing
  if (!counts || step < throwStep) return { ...next, thrown };
  const finished = next.throwStep > throwStep;
  return { ...next, thrown: [...thrown, { swimId: swim.swimId, day: today, step, finished }] };
}

/** One step under the one that was thrown that day, also when the swim gave the next one. */
function throwsAfterPain(c: Comeback, threw: number | null): Throwing {
  const { throwStep, goodThrowDays, thrown } = c;
  if (throwStep === 0 || threw === null) return { throwStep, goodThrowDays, thrown };
  // A pain in the water and a sore joint the day after take two steps
  const next = afterThrows(c, Math.min(throwStep, threw), { hurt: true, hard: false }, false);
  return { ...next, thrown: thrownBefore(c, next) };
}

const thrownBefore = ({ thrown }: Comeback, { throwStep }: Ladder): Thrown[] =>
  thrown.filter(({ step }) => step < throwStep);

/** The answer to how it was the day after. Tired muscles are fine, a sore joint isn't. */
export function dayAfter(c: Comeback, soreJoint: boolean, today: string): Comeback {
  if (!soreJoint) return { ...c, lastSwim: null };
  // With two swims on that day only one counted, and it isn't always the last one
  const counted = c.counted.find(({ day }) => day === c.lastSwim?.day);
  const throwing = throwsAfterPain(c, c.threwLast);
  return {
    ...(counted ? uncount(c, counted.swimId, []) : c),
    ...throwing,
    // The good days of this step start again, also when nothing was thrown
    goodThrowDays: 0,
    thrown: thrownBefore(c, throwing),
    lastSwim: null,
    soreOn: today,
    restUntil: restFor(c, REST_AFTER_SORE, today),
  };
}

/**
 * Takes a swim back that is deleted or was sore, with the step up when it finished its stage or its
 * throwing step. `others`: the swims of this comeback that are still in the log. Another one on the
 * day of a deleted swim is still the one swim of that day, and we still ask about it.
 */
export function uncount(
  c: Comeback,
  swimId: string,
  others: { swimId: string; day: string }[],
): Comeback {
  const at = c.counted.findIndex((swim) => swim.swimId === swimId);
  const taken = c.counted[at];
  const left = c.counted.filter((_, i) => i !== at);
  const next: Comeback = { ...c, ...withoutThrows(c, swimId), counted: left };
  if (c.lastSwim?.swimId === swimId) {
    const { day } = c.lastSwim;
    const other = others.find((swim) => swim.day === day && swim.swimId !== swimId);
    next.lastSwim = other ? { swimId: other.swimId, day } : null;
  }
  if (!taken) return next;
  if (taken.finished) {
    next.stage = taken.stage;
    // The swims after it belong to a stage that starts again
    next.counted = left.slice(0, at);
  }
  // It may be the swim that ended the half after a pain, which `restUntil` still tells
  if (next.stage === 1 && c.restUntil !== null && goodSwims(next) === 0) next.half = true;
  return next;
}

/**
 * A step needs its good days in the log, so it starts again without the swim that gave it, and also
 * when too few of its days are left. The throws of the steps after it go too.
 */
function withoutThrows(c: Comeback, swimId: string): Throwing {
  const { throwStep, goodThrowDays, thrown } = c;
  const taken = thrown.find((swim) => swim.swimId === swimId);
  if (!taken) return { throwStep, goodThrowDays, thrown };
  const left = thrown.filter((swim) => swim !== taken);
  const { step } = taken;
  const days = left.filter((swim) => swim.step === step);
  if (step === throwStep) return { throwStep, goodThrowDays: days.length, thrown: left };
  if (!taken.finished && days.length >= DAYS_PER_STEP)
    return { throwStep, goodThrowDays, thrown: left };
  const before = left.filter((swim) => swim.step < step);
  const again = days.map((swim) => ({ ...swim, finished: false }));
  return { throwStep: step, goodThrowDays: days.length, thrown: [...before, ...again] };
}

/** The stage changed by hand. The days of rest stay. */
export function moveStage(c: Comeback, by: -1 | 1): Comeback {
  const stage = stageBy(c.stage, by);
  return stage === c.stage ? c : { ...c, stage, counted: [], half: false };
}

const stageBy = (stage: Stage, by: -1 | 1): Stage =>
  Math.min(LAST, Math.max(1, stage + by)) as Stage;

/** Never shorter than the rest that is there already. */
function restFor({ restUntil }: Comeback, days: number, today: string): string {
  const until = dayBefore(today, -days);
  return restUntil !== null && restUntil > until ? restUntil : until;
}
