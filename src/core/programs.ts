/**
 * The rules of GZCLP and 5/3/1: the first weight of a lift, its sets today, and what a finished
 * workout changes. Both programs load a barbell, so weights are in steps of 2.5 kg.
 */
import type { ProgramLift, Routine, RoutineExercise } from "./routineTypes";
import type { LoggedSet } from "./targetTypes";

/** With `orMore` you do as many reps as you can, and `reps` is the least. */
export type ProgramSet = { kg: number; reps: number; orMore: boolean };

/** `missing`: a set that wasn't done, in a workout that was too hard for the second time in a row. */
export type ProgramDone = LoggedSet & { missing?: true };

export type ProgramState = {
  /** The weight of the sets. In 5/3/1 it is the training weight, which the sets are a part of. */
  kg: number;
  /** GZCLP: 0 is the first row of `stages`, and each missed workout goes one down.
   * 5/3/1: how many weeks of this round were missed. */
  stage: number;
  /** 5/3/1: 0 is week 1. */
  week: number;
  /** 5/3/1: how many workouts of this week are done. */
  times: number;
  /** 5/3/1: `stage` already counts this week, so another missed rep doesn't add to it. */
  weekMissed: boolean;
  /** GZCLP medium lift: the last weight with sets of 10, which it starts again from. */
  firstKg: number | null;
  /** 5/3/1: how many rounds in a row had a missed week. */
  missedRounds: number;
};

/** Where a lift began in its program, and since when. `from` is a time such as
 * `2026-12-27T18:00:00.000Z`. */
export type ProgramStart = { start: ProgramState; from: string };

/** Which steps count: legs and deadlifts, or the upper body. */
type Body = "lower" | "upper";
type Advance = { state: ProgramState; why: string };

const LEGS = ["glutes", "quads", "hamstrings", "adductors", "abductors", "calves"];

/** Legs and deadlifts go up by the bigger step. */
export const isLowerBody = ({ catalogId, muscles }: RoutineExercise): boolean =>
  !!catalogId?.includes("deadlift") || !!muscles?.main.some((muscle) => LEGS.includes(muscle));
type Week = { main: [percent: number, reps: number][]; lighter?: true };

const LIGHTER_WEEK: Week = {
  main: [
    [40, 5],
    [50, 5],
    [60, 5],
  ],
  lighter: true,
};

/** All numbers of the two programs. */
const RULES = {
  /** What a finished workout adds, or a finished round in 5/3/1. */
  stepKg: { lower: 5, upper: 2.5 },
  /** The best five reps are this part of the one-rep max. */
  fiveOfMaxPercent: 86.3,
  t1: {
    startPercentOfFive: 85,
    stages: [
      { sets: 5, reps: 3 },
      { sets: 6, reps: 2 },
      { sets: 10, reps: 1 },
    ],
    restartPercent: 90,
  },
  t2: {
    startPercentOfMax: 62,
    stages: [
      { sets: 3, reps: 10 },
      { sets: 3, reps: 8 },
      { sets: 3, reps: 6 },
    ],
    /** Used when the lift got no further than the weight where 3 x 10 was missed. */
    restartPercent: 90,
  },
  t3: { sets: 3, reps: 15, repsToGoUp: 25, stepKg: 2.5, restartPercent: 90 },
  w531: {
    startPercentOfMax: 90,
    /** The training weight goes down by this many steps after three missed weeks in one round,
     * or after this many rounds in a row with a missed week. */
    stepsDown: 3,
    missedRoundsToGoDown: 2,
    /** Percent of the training weight, and reps. */
    weeks: [
      {
        main: [
          [65, 5],
          [75, 5],
          [85, 5],
        ],
      },
      {
        main: [
          [70, 3],
          [80, 3],
          [90, 3],
        ],
      },
      {
        main: [
          [75, 5],
          [85, 3],
          [95, 1],
        ],
      },
    ] as Week[],
    /** First Set Last repeats the first weight of the day. */
    fsl: { sets: 5, reps: 5 },
    /** Boring But Big, which also has a lighter fourth week. */
    bbb: { sets: 5, reps: 10, percent: 55, lighterPercent: 45, fourthWeek: LIGHTER_WEEK },
  },
};

const PLATE_STEP_KG = 2.5;
const EMPTY_BAR_KG = 20;

const toBar = (kg: number): number =>
  Math.max(EMPTY_BAR_KG, Math.round(kg / PLATE_STEP_KG) * PLATE_STEP_KG);
const part = (kg: number, percent: number): number => toBar((kg * percent) / 100);
const partOfMax = (bestFiveKg: number, percent: number): number =>
  toBar((bestFiveKg * percent) / RULES.fiveOfMaxPercent);

const same = (state: ProgramState, because: string): Advance => ({
  state,
  why: `${because}, so this stays the same.`,
});

/** The row of a table. States come from `startState` and `advance`, so it is always there. */
function rowOf<T>(rows: readonly T[], index: number): T {
  const row = rows[index];
  if (!row) throw new Error(`The program has no step ${index}`);
  return row;
}

const repeat = (sets: number, set: ProgramSet): ProgramSet[] =>
  Array.from({ length: sets }, () => ({ ...set }));

function lastOrMore(sets: ProgramSet[]): ProgramSet[] {
  return sets.map((set, i) => ({ ...set, orMore: i === sets.length - 1 }));
}

const weeksOf = (lift: ProgramLift): Week[] =>
  lift.back === "bbb" ? [...RULES.w531.weeks, RULES.w531.bbb.fourthWeek] : RULES.w531.weeks;

/** The three sets that count in 5/3/1. */
function mainSets(lift: ProgramLift, state: ProgramState): ProgramSet[] {
  const { main, lighter } = rowOf(weeksOf(lift), state.week);
  const sets = main.map(([percent, reps]) => ({
    kg: part(state.kg, percent),
    reps,
    orMore: false,
  }));
  return lighter ? sets : lastOrMore(sets);
}

/** The lighter sets after them. */
function backOffSets(lift: ProgramLift, state: ProgramState): ProgramSet[] {
  const { main, lighter } = rowOf(weeksOf(lift), state.week);
  const { fsl, bbb } = RULES.w531;
  if (lift.back === "bbb") {
    const kg = part(state.kg, lighter ? bbb.lighterPercent : bbb.percent);
    return repeat(bbb.sets, { kg, reps: bbb.reps, orMore: false });
  }
  const kg = part(state.kg, rowOf(main, 0)[0]);
  return repeat(fsl.sets, { kg, reps: fsl.reps, orMore: false });
}

/** `bestFiveKg` is the most that the person can lift for five reps. */
export function startState(l: ProgramLift, bestFiveKg: number): ProgramState {
  const start = (kg: number): ProgramState => ({
    kg,
    stage: 0,
    week: 0,
    times: 0,
    weekMissed: false,
    firstKg: null,
    missedRounds: 0,
  });
  switch (l.kind) {
    case "t1":
      return start(part(bestFiveKg, RULES.t1.startPercentOfFive));
    case "t2":
      return start(partOfMax(bestFiveKg, RULES.t2.startPercentOfMax));
    case "t3":
      // The person chooses the weight in the first workout
      return start(0);
    case "w531":
      return start(partOfMax(bestFiveKg, RULES.w531.startPercentOfMax));
  }
}

/** The full weights. A pain or an injury makes them lighter later, in `dayPlan`. */
export function setsFor(l: ProgramLift, s: ProgramState): ProgramSet[] {
  switch (l.kind) {
    case "t1": {
      const { sets, reps } = rowOf(RULES.t1.stages, s.stage);
      return lastOrMore(repeat(sets, { kg: s.kg, reps, orMore: false }));
    }
    case "t2": {
      const { sets, reps } = rowOf(RULES.t2.stages, s.stage);
      return repeat(sets, { kg: s.kg, reps, orMore: false });
    }
    case "t3": {
      const { sets, reps } = RULES.t3;
      return lastOrMore(repeat(sets, { kg: s.kg, reps, orMore: false }));
    }
    case "w531":
      return [...mainSets(l, s), ...backOffSets(l, s)];
  }
}

/** After missed reps at a weight: the next stage, or a new start after the last one. */
function afterMissed(kind: "t1" | "t2", s: ProgramState): Advance {
  const stage = s.stage + 1;
  const next = RULES[kind].stages[stage];
  if (next) {
    const firstKg = kind === "t2" && s.stage === 0 ? s.kg : s.firstKg;
    const why = `You missed a rep. Keep ${s.kg} kg and do ${next.sets} sets of ${next.reps}.`;
    return { state: { ...s, stage, firstKg }, why };
  }
  const first = rowOf(RULES[kind].stages, 0);
  if (kind === "t1") {
    const kg = part(s.kg, RULES.t1.restartPercent);
    return {
      state: { ...s, kg, stage: 0, firstKg: null },
      why: `Start again at ${kg} kg with ${first.sets} sets of ${first.reps}.`,
    };
  }
  // Back to where 3 x 10 was missed, or lighter when the lift never got past it
  const first10 = s.firstKg ?? s.kg;
  const kg = s.kg > first10 ? first10 : part(s.kg, RULES.t2.restartPercent);
  return {
    state: { ...s, kg, stage: 0, firstKg: null },
    why: `Back to ${first.sets} sets of ${first.reps}, with ${kg} kg.`,
  };
}

function advanceStages(kind: "t1" | "t2", s: ProgramState, done: LoggedSet[], body: Body): Advance {
  const { sets, reps } = rowOf(RULES[kind].stages, s.stage);
  if (done.length < sets) return same(s, `You did ${done.length} of ${sets} sets`);
  const heavyEnough = done.filter(({ kg }) => kg >= s.kg).slice(0, sets);
  // First, because people often take a lighter weight after a missed rep
  if (heavyEnough.some((set) => (set.reps ?? 0) < reps)) return afterMissed(kind, s);
  if (heavyEnough.length < sets) return same(s, `You used less than ${s.kg} kg`);
  const kg = s.kg + RULES.stepKg[body];
  return { state: { ...s, kg }, why: `You got every rep, so the weight goes up to ${kg} kg.` };
}

/** This lift has no lighter stage, so it follows the weight that the person used. */
function advanceSmall(s: ProgramState, done: ProgramDone[]): Advance {
  const { sets, repsToGoUp, stepKg, restartPercent } = RULES.t3;
  if (done.some(({ missing }) => missing)) {
    // Never more, also under the empty bar
    const kg = Math.min(s.kg, part(s.kg, restartPercent));
    return { state: { ...s, kg }, why: `It was too hard twice, so the weight is ${kg} kg.` };
  }
  // Extra light sets don't count, unless the whole day was lighter
  const heavyEnough = done.filter(({ kg }) => kg >= s.kg);
  const counted = (heavyEnough.length < sets ? done : heavyEnough).slice(0, sets);
  const isUnfinished = counted.length < sets;
  const last = counted.at(-1);
  if (!last || (isUnfinished && s.kg > 0)) {
    return same(s, `You did ${done.length} of ${sets} sets`);
  }
  const usedKg = last.kg;
  if (usedKg === 0) return same(s, "The last set has no weight");
  const reps = last.reps ?? 0;
  if (!isUnfinished && reps >= repsToGoUp) {
    const kg = usedKg + stepKg;
    return {
      state: { ...s, kg },
      why: `You did ${reps} on the last set, so the weight goes up to ${kg} kg.`,
    };
  }
  return {
    state: { ...s, kg: usedKg },
    why: `The weight goes up when you reach ${repsToGoUp} on the last set.`,
  };
}

const sameWeekAgain = (timesLeft: number, week: number, weeks: number): string => {
  const again = timesLeft === 1 ? "once more" : `${timesLeft} more times`;
  return `Same week ${again}, then ${week + 1 < weeks ? `week ${week + 2}` : "a new round"}.`;
};

/** The week goes on when the main weights were lifted in all its workouts. Missed reps count at the
 * end of the round. */
function advanceWeek(
  l: ProgramLift,
  s: ProgramState,
  done: LoggedSet[],
  body: Body,
  perWeek: number,
): Advance {
  const heaviestFirst = (sets: { kg: number }[]) => sets.map(({ kg }) => kg).sort((a, b) => b - a);
  const main = mainSets(l, s);
  const planned = heaviestFirst(main);
  if (done.length < planned.length) {
    return same(s, `You did ${done.length} of the ${planned.length} main sets`);
  }
  // Heaviest first, so an extra light set doesn't count as one of the three
  const used = heaviestFirst(done);
  // A missed rep at full weight makes it a missed week, also when the sets after it are lighter
  const hasMissedAtWeight = main.some((m, i) => {
    const set = done[i];
    return set !== undefined && set.kg >= m.kg && (set.reps ?? 0) < m.reps;
  });
  if (!hasMissedAtWeight && planned.some((kg, i) => (used[i] ?? 0) < kg)) {
    return same(s, "You used less than planned");
  }
  const top = rowOf(main, main.length - 1);
  const isMissed = !done.some(({ kg, reps }) => kg >= top.kg && (reps ?? 0) >= top.reps);
  const weeks = weeksOf(l);
  const isNewMiss = isMissed && !s.weekMissed && !rowOf(weeks, s.week).lighter;
  const stage = s.stage + (isNewMiss ? 1 : 0);
  const times = s.times + 1;
  if (times < perWeek) {
    return {
      state: { ...s, stage, times, weekMissed: s.weekMissed || isNewMiss },
      why: sameWeekAgain(perWeek - times, s.week, weeks.length),
    };
  }
  const week = s.week + 1;
  const next = weeks[week];
  if (next) {
    const why = `Next is week ${week + 1}${next.lighter ? ", a lighter one" : ""}.`;
    return { state: { ...s, stage, week, times: 0, weekMissed: false }, why };
  }
  const step = RULES.stepKg[body];
  const missedRounds = stage > 0 ? s.missedRounds + 1 : 0;
  const newRound = (kg: number, count = 0): ProgramState => ({
    ...s,
    kg,
    stage: 0,
    week: 0,
    times: 0,
    weekMissed: false,
    missedRounds: count,
  });
  if (stage === RULES.w531.weeks.length || missedRounds === RULES.w531.missedRoundsToGoDown) {
    const kg = toBar(s.kg - RULES.w531.stepsDown * step);
    // With the empty bar there is nothing to take off
    const lighter = kg < s.kg ? " a little lighter," : "";
    return {
      state: newRound(kg),
      why: `Start again${lighter} with a training weight of ${kg} kg.`,
    };
  }
  if (stage > 0) {
    return {
      state: newRound(s.kg, missedRounds),
      why: `You missed a rep this round, so your training weight stays at ${s.kg} kg.`,
    };
  }
  return {
    state: newRound(s.kg + step),
    why: `A new round starts, with ${step} kg more on your training weight.`,
  };
}

/** How often this lift comes as 5/3/1 in one round of the plan. `key` is its id in the catalog, or
 * the id of an own exercise. */
export function timesPerWeek(key: string, routines: Routine[]): number {
  const withIt = routines.filter(
    (routine) =>
      routine.sport === "lift" &&
      routine.exercises.some(
        ({ catalogId, ownId, program }) => (catalogId ?? ownId) === key && program?.kind === "w531",
      ),
  );
  return Math.max(1, withIt.length);
}

/** What one workout of this lift changes, and the reason in words for the person. `perWeek` comes
 * from `timesPerWeek`, and only 5/3/1 uses it. */
export function advance(
  l: ProgramLift,
  s: ProgramState,
  done: ProgramDone[],
  lowerBody: boolean,
  perWeek = 1,
): Advance {
  const work = done.filter(({ warmup }) => !warmup);
  const body = lowerBody ? "lower" : "upper";
  switch (l.kind) {
    case "t1":
    case "t2":
      return advanceStages(l.kind, s, work, body);
    case "t3":
      return advanceSmall(s, work);
    case "w531":
      return advanceWeek(
        l,
        s,
        work.filter(({ missing }) => !missing),
        body,
        perWeek,
      );
  }
}

/** The state after all workouts of one lift, oldest first. */
export function replay(
  l: ProgramLift,
  start: ProgramState,
  history: ProgramDone[][],
  lowerBody: boolean,
  perWeek = 1,
): ProgramState {
  return history.reduce((state, done) => advance(l, state, done, lowerBody, perWeek).state, start);
}
