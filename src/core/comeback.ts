/**
 * The way back into the pool after an injury or a long break, ported from our prototype: five
 * stages, and good swims without pain move a person on. What a stage allows is in `allowed.ts`.
 */
import type { Stage, StageNow } from "./allowed";
import { dayBefore } from "./body";
import { PARTS, type SwimLevel } from "./poolParts";
import type { PoolPart, PoolPartId } from "./poolTypes";
import type { SwimResult } from "./swim";

/** `finished`: this swim completed its stage. */
export type Counted = { swimId: string; day: string; stage: Stage; finished: boolean };

export type Comeback = StageNow & {
  id: string;
  /** null after a long break. */
  injuryId: string | null;
  /**
   * The good swims since the last time the stage was changed by hand, the oldest first. When a
   * stage is taken back, the ones after it go too, and a pain keeps only the stages before this one.
   */
  counted: Counted[];
  /** The first day you can swim again. It stays when that day is over. */
  restUntil: string | null;
  /** The swim whose next day we haven't asked about. */
  lastSwim: { swimId: string; day: string } | null;
  /** The day the injured place was sore. Every swim of that day is the easy one. */
  soreOn: string | null;
  /** The throwing step of the last swim. */
  threwLast: number | null;
  /** Half of stage 1, after a pain in it. */
  half: boolean;
};

export type ComebackSwim = SwimResult & {
  swimId: string;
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
export function comebackParts({ stage, half }: Comeback, level: SwimLevel): PoolPart[] {
  return WRITTEN[stage].map((part) => {
    const fitted = shortRepeats(part, level);
    return half ? { ...fitted, repeats: Math.ceil(fitted.repeats / 2) } : fitted;
  });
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
    threwLast: swim.threw ? c.throwStep : earlier,
  };
  if (swim.hurt !== null) {
    const stage = stageBy(c.stage, -1);
    return {
      ...next,
      stage,
      counted: c.counted.filter((counted) => counted.stage < stage),
      restUntil: restFor(c, REST_AFTER_PAIN, today),
      half: c.stage === 1,
    };
  }
  const resting = c.soreOn === today || (c.restUntil !== null && today < c.restUntil);
  const good = swim.finished && swim.feel !== "hard" && !swim.stageMoved;
  if (!good || second || resting) return next;

  const finished = goodSwims(c) + 1 >= needed(c);
  return {
    ...next,
    stage: finished ? stageBy(c.stage, 1) : c.stage,
    counted: [...c.counted, { swimId, day: today, stage: c.stage, finished }],
    half: false,
  };
}

/** The answer to how it was the day after. Tired muscles are fine, a sore joint isn't. */
export function dayAfter(c: Comeback, soreJoint: boolean, today: string): Comeback {
  if (!soreJoint) return { ...c, lastSwim: null };
  // With two swims on that day only one counted, and it isn't always the last one
  const counted = c.counted.find(({ day }) => day === c.lastSwim?.day);
  return {
    ...(counted ? uncount(c, counted.swimId, []) : c),
    lastSwim: null,
    soreOn: today,
    restUntil: restFor(c, REST_AFTER_SORE, today),
  };
}

/**
 * Takes a swim back that is deleted or was sore, with the step up when it finished its stage.
 * `others`: the swims of this comeback that are still in the log. Another one on the day of a
 * deleted swim is still the one swim of that day, and we still ask about it.
 */
export function uncount(
  c: Comeback,
  swimId: string,
  others: { swimId: string; day: string }[],
): Comeback {
  const at = c.counted.findIndex((swim) => swim.swimId === swimId);
  const taken = c.counted[at];
  const left = c.counted.filter((_, i) => i !== at);
  const next: Comeback = { ...c, counted: left };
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
