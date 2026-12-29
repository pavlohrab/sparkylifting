/**
 * What each stage of the way back allows in the water, ported from our prototype: which parts, how
 * many meters, how long in one place and which throws. It is calculated from the comeback, the
 * injuries and the finished swims, and never stored.
 */
import type { Body, Injury, InjuryArea, Side, Throws } from "./body";
import { daysBetween } from "./body";
import { lastOver } from "./bodyState";
import { type Load, PARTS, type SwimLevel } from "./poolParts";
import type { PoolPart, PoolPartId } from "./poolTypes";

export type Stage = 1 | 2 | 3 | 4 | 5;

/**
 * `area` is null after a long break without an injury. `throwStep` is 0 until a doctor or
 * physiotherapist said yes to throwing. `goodThrowDays` counts the good days in this step.
 */
export type StageNow = {
  area: InjuryArea | null;
  side: Side | null;
  stage: Stage;
  throwStep: 0 | 1 | 2 | 3 | 4 | 5;
  goodThrowDays: number;
  slowly: boolean;
};

/**
 * `healed`: the injury is over, and the swims go up again row by row. `begun`: the injury has or
 * had a comeback, or there was a swim since it healed. `onlyThrows`: the rows are over, and only
 * the throws and the hands still wait. `swum`: there were enough good swims after that, so the parts
 * in `SWUM` don't wait for the throws any more.
 */
export type StageRow = {
  at: StageNow;
  healed: boolean;
  begun: boolean;
  onlyThrows: boolean;
  swum: boolean;
};

/** A comeback that was stopped, with its last stage. */
export type Stopped = StageNow & { endedAt: string; soreOn: string | null };

/**
 * `legs`: not while the injury is a shoulder or an arm. With one of these, `throws` wait for the last
 * throwing step, and `hands` until there were two good days in it.
 */
export type AllowedRow = {
  meters: number;
  holds: { repeats: number; seconds: number };
  parts: PoolPartId[];
  legs: PoolPartId[];
  throws: PoolPartId[];
  hands: PoolPartId[];
};

/**
 * One row for each stage. A part also stays in the stages after it, and a part that is in no row is
 * allowed in no stage. `kick` is here twice, because holding a board loads the shoulder.
 */
export const ALLOWED: readonly AllowedRow[] = [
  {
    meters: 200,
    holds: { repeats: 4, seconds: 15 },
    parts: ["easy", "backkick", "egg"],
    legs: ["wallkick"],
    throws: [],
    hands: [],
  },
  {
    meters: 300,
    holds: { repeats: 6, seconds: 15 },
    parts: ["steady"],
    legs: [],
    throws: [],
    hands: [],
  },
  {
    meters: 450,
    holds: { repeats: 6, seconds: 20 },
    parts: ["flykick", "eggmove", "eggfwd"],
    legs: ["kick"],
    throws: [],
    hands: [],
  },
  {
    meters: 500,
    holds: { repeats: 8, seconds: 20 },
    // prettier-ignore
    parts: [
      "back", "breast", "breastkick", "roll", "kick", "pull", "catchup", "single", "side", "scull", "zigzag",
      "backpolo", "kside", "jump", "lunge", "sprint", "turn", "mednofly", "medfree", "mednoleg",
    ],
    legs: [],
    throws: [],
    // prettier-ignore
    hands: [
      "easythrow", "pass", "eggball", "pickup", "egghands", "fly", "medley", "medley2", "strokes",
      "mednobr",
    ],
  },
  {
    meters: 550,
    holds: { repeats: 8, seconds: 30 },
    parts: ["four", "fast", "headup", "repeat", "break", "stopgo", "dribble"],
    legs: [],
    throws: ["press", "post", "counter", "eggwall"],
    // prettier-ignore
    hands: [
      "fake", "longpass", "shoot", "driveshot", "khands", "scissor", "kcorner", "oneone",
    ],
  },
];

/** Allowed in every stage after a long break without an injury. */
// prettier-ignore
const BREAK: PoolPartId[] = [
  "steady", "back", "breast", "breastkick", "fly", "kick", "pull", "catchup", "single", "side", "scull",
  "flykick", "roll", "zigzag", "backpolo", "headup", "egghands", "khands", "eggball", "pickup",
  "eggmove", "eggfwd", "kside", "medley", "medley2", "strokes", "mednofly", "medfree", "mednobr",
  "mednoleg",
];

/** Done with less force before stage 5 when the doctor said slowly. */
const STRONG: PoolPartId[] = ["jump", "lunge", "scissor", "kcorner", "khands"];

/** Fast, but not flat out in stage 4. */
const FLAT_OUT: PoolPartId[] = ["sprint", "turn"];

/**
 * The parts in `hands` that somebody who never throws gets back too. The others in `hands` have a
 * ball or a jump, or are for the goal, so they keep waiting for the throwing steps.
 */
const SWUM: PoolPartId[] = ["fly", "medley", "medley2", "strokes", "mednobr", "egghands"];

const LEG_LOADS: Partial<Record<Stage, Load[]>> = {
  3: ["eggbeater", "kick"],
  4: ["flykick", "breastkick"],
  5: ["jump", "contact"],
};
/** The loads that a stage opens again. Throws and contact of a shoulder or an arm aren't here. */
const OPENS: Record<InjuryArea, Partial<Record<Stage, Load[]>>> = {
  shoulder: { 4: ["arms", "front"], 5: ["overhead"] },
  arm: { 4: ["arms", "front", "hands"], 5: ["overhead"] },
  hip: LEG_LOADS,
  knee: LEG_LOADS,
  ankle: { 3: ["eggbeater", "kick"], 4: ["flykick"], 5: ["breastkick", "jump", "contact"] },
  back: { 4: ["back"], 5: ["trunk", "contact"] },
  head: { 5: ["throw", "contact"] },
  other: { 5: ["throw", "contact"] },
  chest: {},
  abs: {},
  lats: {},
};

/** The five throwing steps. `name` is what a text calls the next one. */
export const THROW_STEPS = [
  { repeats: 3, reps: 8, name: "light throws, 3 to 4 m" },
  { repeats: 4, reps: 10, name: "light throws, 5 m" },
  { repeats: 5, reps: 10, name: "throws, 8 m" },
  { repeats: 4, reps: 8, name: "harder throws, 8 to 10 m" },
  { repeats: 4, reps: 5, name: "shots, 5 m" },
];

/** Good days in a step before the next one, and in the last step before everything is open. */
export const DAYS_PER_STEP = 2;

/** Days with a good swim and no throw, after the rows are over, before `SWUM` is open. */
const SWUM_DAYS = 2;

const STAGES: Stage[] = [1, 2, 3, 4, 5];
const LAST: Stage = 5;

/** The first swim after an injury has healed never has more than this row. */
const FIRST_SWIM: Stage = 3;

export const isArm = (area: InjuryArea | null) => area === "shoulder" || area === "arm";

export type Limits = {
  /** null: no limit. */
  meters: number | null;
  holds: AllowedRow["holds"] | null;
  handsLow: boolean;
  /** What a person reads when the swim got shorter. */
  cutMeters: string;
  cutHolds: string;
  /** Why the part has to wait, or an empty text. */
  late(part: PoolPart): string;
  /** `calm`: fast, but not flat out. `low`: a jump with the hands low. */
  soften(part: PoolPart): { part: PoolPart; calm: boolean; low: boolean };
};

const NO_LIMITS: Limits = {
  meters: null,
  holds: null,
  handsLow: false,
  cutMeters: "",
  cutHolds: "",
  late: () => "",
  soften: (part) => ({ part, calm: false, low: false }),
};

/** With more than one row, a part has to be in all of them, and the smallest numbers count. */
export function limitsOf(rows: StageRow[]): Limits {
  const all = rows.map(limitsOfRow);
  // Meters and holds go up together, so both come from the same row
  const metersOf = ({ meters }: Limits) => meters ?? Infinity;
  const strictest = [...all].sort((a, b) => metersOf(a) - metersOf(b))[0];
  if (!strictest) return NO_LIMITS;
  return {
    ...strictest,
    handsLow: all.some(({ handsLow }) => handsLow),
    late: (part) => all.map((limits) => limits.late(part)).find(Boolean) ?? "",
    soften(part) {
      const soft = all.map((limits) => limits.soften(part));
      return { part, calm: soft.some(({ calm }) => calm), low: soft.some(({ low }) => low) };
    },
  };
}

type List = "parts" | "legs" | "throws" | "hands";

function limitsOfRow(row: StageRow): Limits {
  const { area, stage, throwStep, goodThrowDays, slowly } = row.at;
  const arm = isArm(area);
  const lastStep = stage === LAST && throwStep === 5;
  const handsFree = !arm || (lastStep && goodThrowDays >= DAYS_PER_STEP);
  const upTo = (list: List, part: PoolPartId) =>
    ALLOWED.slice(0, stage).some((allowed) => allowed[list].includes(part));

  function isAllowed({ part, step }: PoolPart): boolean {
    // Only these two are throws of the ladder, and only a shoulder or an arm has one
    if (arm && step && part === "easythrow") return throwStep > 0 && upTo("hands", part);
    if (arm && step && part === "shoot") return lastStep;
    return (
      upTo("parts", part) ||
      ((!arm || row.onlyThrows) && upTo("legs", part)) ||
      ((!arm || lastStep) && upTo("throws", part)) ||
      (handsFree && upTo("hands", part)) ||
      (row.swum && SWUM.includes(part)) ||
      (area === null && BREAK.includes(part))
    );
  }

  function whyLate({ part }: PoolPart): string {
    const from = stageOf(part, arm);
    const next = THROW_STEPS[throwStep - 1];
    // The rows have come this far, so it waits for the throwing steps
    if (row.healed && arm && next && !handsFree && from !== null && from <= stage) {
      const throws = row.swum || upTo("throws", part) || PARTS[part].loads.includes("throw");
      return throws
        ? `Throws come back in five steps. Next: ${next.repeats} × ${next.reps} ${next.name}.`
        : "Keep your hands low for now.";
    }
    if (row.healed) {
      return row.begun
        ? "Not yet. It comes back after more good swims."
        : "Not in your first swim back.";
    }
    if (!row.begun) return "Not while you are injured.";
    if (from === null) return "Not yet.";
    if (from > stage) return `Not before stage ${from}.`;
    return upTo("throws", part) ? "Not yet." : "Keep your hands low for now.";
  }

  const { meters, holds } = ALLOWED[stage - 1]!;
  const when = whenOf(row);
  return {
    meters: row.onlyThrows ? null : meters,
    holds: row.onlyThrows ? null : holds,
    handsLow: !handsFree && !row.swum,
    cutMeters: row.onlyThrows ? "" : `Not more than ${meters} m ${when}.`,
    cutHolds: row.onlyThrows
      ? ""
      : `Not more than ${holds.repeats} × ${holds.seconds} s in one place ${when}.`,
    late: (part) => (isAllowed(part) ? "" : whyLate(part)),
    soften: (part) => ({
      part,
      calm:
        (stage === 4 && FLAT_OUT.includes(part.part)) ||
        (slowly && area !== null && stage < LAST && STRONG.includes(part.part)),
      low: !handsFree && part.part === "jump",
    }),
  };
}

/** The end of the sentence that says why a swim got shorter. */
function whenOf({ at, healed, begun }: StageRow): string {
  if (healed) return begun ? "today. Each good swim adds more" : "in your first swim back";
  return begun ? `in stage ${at.stage}` : "while you are injured";
}

/** The first stage with the part, or null when no stage has it. */
function stageOf(part: PoolPartId, arm: boolean): Stage | null {
  const lists: List[] = arm ? ["parts", "throws", "hands"] : ["parts", "legs", "throws", "hands"];
  return (
    STAGES.find((stage) => lists.some((list) => ALLOWED[stage - 1]![list].includes(part))) ?? null
  );
}

/** What the stage opens again, for the injury of this comeback and its side only. */
export function openedLoads({ area, stage, throwStep }: StageNow): Load[] {
  if (area === null) return [];
  const opened = STAGES.filter((s) => s <= stage).flatMap((s) => OPENS[area][s] ?? []);
  return isArm(area) && stage === LAST && throwStep === 5
    ? [...opened, "throw", "contact"]
    : opened;
}

/** Where a long break without an injury starts. */
export function breakStage(level: SwimLevel): Stage {
  if (level >= 400) return 3;
  return level >= 200 ? 2 : 1;
}

/**
 * The rows that count now: the comeback, every other open injury, and every injury that has healed
 * until enough good swims came after it. A comeback that was stopped keeps its last stage until the
 * injury is healed. An injury without any comeback has row 1.
 */
export function rowsNow(current: StageNow | null, stopped: Stopped[], body: Body): StageRow[] {
  const rows: StageRow[] = [];
  if (current)
    rows.push({ at: current, healed: false, begun: true, onlyThrows: false, swum: false });
  for (const injury of body.injuries) {
    if (current && covers(current, injury)) continue;
    const last = comebackOf(injury, stopped);
    const at = last ? stageNowOf(last) : firstStage(injury);
    rows.push({ at, healed: false, begun: !!last, onlyThrows: false, swum: false });
  }
  for (const entry of body.over) {
    if (!("area" in entry) || (current && covers(current, entry))) continue;
    const real = lastOver(body, null, (other) => other === entry) !== null;
    const row = real ? healedRow(entry, stopped, body) : null;
    if (row) rows.push(row);
  }
  return rows;
}

/** The row of an injury that has healed, or null when it limits nothing any more. */
function healedRow(injury: Injury, stopped: Stopped[], body: Body): StageRow | null {
  const last = comebackOf(injury, stopped);
  const swims = swimsAfter(injury, body);
  const good = swims.filter((swim) => swim.good);
  const goodDays = [...new Set(good.map(({ day }) => day))];
  const start = Math.min(last?.stage ?? 1, FIRST_SWIM);
  const row = start + goodDays.length;
  const over = row > LAST;
  const ladder = isArm(injury.area) ? ladderAfter(last, swims) : null;
  const waiting = ladder && !isDone(ladder) ? ladder : null;
  if (over && !waiting) return null;
  // With the steps done, throws still wait until the rows are over
  const at = { ...firstStage(injury), ...waiting, stage: STAGES[row - 1] ?? LAST };
  const rowDays = goodDays.slice(0, LAST + 1 - start);
  const later = good.filter(({ day, throws }) => !throws && !rowDays.includes(day));
  const swum = waiting !== null && new Set(later.map(({ day }) => day)).size >= SWUM_DAYS;
  return { at, healed: true, begun: swims.length > 0, onlyThrows: over, swum };
}

export type Ladder = Pick<StageNow, "throwStep" | "goodThrowDays">;

const isDone = ({ throwStep, goodThrowDays }: Ladder): boolean =>
  throwStep === 5 && goodThrowDays >= DAYS_PER_STEP;

/**
 * Where the throwing steps are after an arm or a shoulder has healed. `from` is the comeback that
 * was stopped, and `swims` came after it healed, the oldest first. Good throws outside the steps on
 * two days end them.
 */
export function ladderAfter(from: Ladder | null, swims: Body["workouts"]): Ladder {
  let ladder: Ladder = from?.throwStep
    ? { throwStep: from.throwStep, goodThrowDays: from.goodThrowDays }
    : { throwStep: 1, goodThrowDays: 0 };
  const counted = new Set<string>();
  const outside = new Set<string>();
  for (const { day, good, throws } of swims) {
    if (isDone(ladder)) break;
    if (!throws) continue;
    if (throws.step === null) {
      if (good) outside.add(day);
      if (outside.size >= 2) return { throwStep: 5, goodThrowDays: DAYS_PER_STEP };
      continue;
    }
    ladder = afterThrows(ladder, throws.step, throws, good && !counted.has(day));
    if (good) counted.add(day);
  }
  return ladder;
}

/**
 * One swim with throws of `step`. Pain goes one step down, and a swim that was too hard starts the
 * step again. `counts`: it is the first good one of its day. `top`: the highest step for now.
 */
export function afterThrows(
  { throwStep, goodThrowDays }: Ladder,
  step: number,
  { hurt, hard }: Pick<Throws, "hurt" | "hard">,
  counts: boolean,
  top: Ladder["throwStep"] = 5,
): Ladder {
  if (hurt || hard) {
    // A deleted swim can leave a step in the log that is higher than the one that counts now
    const lower = Math.min(throwStep, Math.max(1, hurt ? step - 1 : step));
    return { throwStep: lower as Ladder["throwStep"], goodThrowDays: 0 };
  }
  if (!counts || step < throwStep) return { throwStep, goodThrowDays };
  const days = goodThrowDays + 1;
  return days >= DAYS_PER_STEP && throwStep < top
    ? { throwStep: (throwStep + 1) as Ladder["throwStep"], goodThrowDays: 0 }
    : { throwStep, goodThrowDays: days };
}

const firstStage = ({ area, side }: Injury): StageNow => ({
  area,
  side,
  stage: 1,
  throwStep: 0,
  goodThrowDays: 0,
  slowly: false,
});

function stageNowOf(last: Stopped): StageNow {
  const { area, side, stage, throwStep, goodThrowDays, slowly } = last;
  return { area, side, stage, throwStep, goodThrowDays, slowly };
}

/** Whether the comeback is for this injury. Without a side it is for both. */
export const covers = (at: StageNow, { area, side }: Pick<Injury, "area" | "side">): boolean =>
  at.area === area && (!at.side || !side || at.side === side);

/** The last comeback for the injury that was stopped, and not one from before it began. */
function comebackOf(injury: Injury, stopped: Stopped[]): Stopped | null {
  const own = stopped.filter(
    (last) => covers(last, injury) && Date.parse(last.endedAt) >= Date.parse(injury.from.at),
  );
  own.sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt));
  return own[0] ?? null;
}

/**
 * The swims that started after the injury healed, the oldest first. One that hurt or was too hard
 * also counts when it ended after that, because its start can have been moved back at Finish.
 */
function swimsAfter({ from, to }: Injury, { workouts }: Body): Body["workouts"] {
  if (!to) return [];
  // Never before its start, also when the clock of the phone went back in between
  const end = Math.max(Date.parse(from.at), Date.parse(to.at));
  const swims = workouts.filter(
    (w) => w.sport !== "lift" && Date.parse(w.good ? w.startedAt : w.finishedAt) > end,
  );
  // As in `swimBack`: by the day and then by their end
  return swims.sort(
    (a, b) => daysBetween(b.day, a.day) || Date.parse(a.finishedAt) - Date.parse(b.finishedAt),
  );
}
