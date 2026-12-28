import { advance, replay, setsFor, startState, timesPerWeek } from "../src/core/programs";
import type { ProgramState } from "../src/core/programs";
import type { ProgramLift, Routine } from "../src/core/routineTypes";
import type { LoggedSet } from "../src/core/targetTypes";

const HEAVY: ProgramLift = { kind: "t1" };
const MEDIUM: ProgramLift = { kind: "t2" };
const SMALL: ProgramLift = { kind: "t3" };
const FSL: ProgramLift = { kind: "w531", back: "fsl" };
const BBB: ProgramLift = { kind: "w531", back: "bbb" };

const LOWER = true;
const UPPER = false;

const at = (kg: number, change: Partial<ProgramState> = {}): ProgramState => ({
  kg,
  stage: 0,
  week: 0,
  times: 0,
  weekMissed: false,
  firstKg: null,
  missedRounds: 0,
  ...change,
});
const set = (kg: number, reps: number | null, warmup = false): LoggedSet => ({
  kg,
  reps,
  seconds: null,
  warmup,
});
const times = (count: number, kg: number, reps: number): LoggedSet[] =>
  Array.from({ length: count }, () => set(kg, reps));
/** The workout as the program asks for it. */
const asPlanned = (lift: ProgramLift, state: ProgramState): LoggedSet[] =>
  setsFor(lift, state).map(({ kg, reps }) => set(kg, reps));
/** The same workout with one rep fewer in the last set. */
const oneMissed = (lift: ProgramLift, state: ProgramState): LoggedSet[] =>
  asPlanned(lift, state).map((each, i, all) =>
    i === all.length - 1 ? { ...each, reps: (each.reps ?? 0) - 1 } : each,
  );
const next = (lift: ProgramLift, state: ProgramState, done: LoggedSet[], lower: boolean) =>
  advance(lift, state, done, lower).state;
const mainKg = (lift: ProgramLift, state: ProgramState): number[] =>
  setsFor(lift, state)
    .slice(0, 3)
    .map(({ kg }) => kg);
const shape = (lift: ProgramLift, state: ProgramState): string => {
  const sets = setsFor(lift, state);
  return `${sets.length} x ${sets[0]?.reps} at ${sets[0]?.kg}`;
};

describe("the heavy lift of GZCLP", () => {
  test("starts at 85% of the best five reps, with as many reps as you can on the last set", () => {
    const start = startState(HEAVY, 100);
    expect(start).toEqual(at(85));
    expect(setsFor(HEAVY, start)).toEqual([
      { kg: 85, reps: 3, orMore: false },
      { kg: 85, reps: 3, orMore: false },
      { kg: 85, reps: 3, orMore: false },
      { kg: 85, reps: 3, orMore: false },
      { kg: 85, reps: 3, orMore: true },
    ]);
  });

  test("goes up when every rep is done, 5 kg for the legs and 2.5 kg for the upper body", () => {
    expect(advance(HEAVY, at(85), times(5, 85, 3), LOWER)).toEqual({
      state: at(90),
      why: "You got every rep, so the weight goes up to 90 kg.",
    });
    expect(next(HEAVY, at(85), times(5, 85, 3), UPPER)).toEqual(at(87.5));
  });

  test("goes through 6 x 2 and 10 x 1 after missed reps, and then starts again lighter", () => {
    const first = advance(HEAVY, at(90), oneMissed(HEAVY, at(90)), LOWER);
    expect(shape(HEAVY, first.state)).toBe("6 x 2 at 90");
    expect(first.why).toBe("You missed a rep. Keep 90 kg and do 6 sets of 2.");
    const second = advance(HEAVY, first.state, oneMissed(HEAVY, first.state), LOWER);
    expect(shape(HEAVY, second.state)).toBe("10 x 1 at 90");
    const third = advance(HEAVY, second.state, oneMissed(HEAVY, second.state), LOWER);
    expect(third).toEqual({ state: at(80), why: "Start again at 80 kg with 5 sets of 3." });
  });

  test("keeps its sets and reps while the weight goes up again", () => {
    expect(next(HEAVY, at(90, { stage: 1 }), times(6, 90, 2), LOWER)).toEqual(at(95, { stage: 1 }));
  });

  test("a missed rep in the first set counts, also when the last set has many", () => {
    const done = [set(85, 2), ...times(3, 85, 3), set(85, 9)];
    expect(next(HEAVY, at(85), done, LOWER)).toEqual(at(85, { stage: 1 }));
  });

  test("an unfinished lift changes nothing, also after a missed rep", () => {
    expect(advance(HEAVY, at(85), times(4, 85, 3), LOWER)).toEqual({
      state: at(85),
      why: "You did 4 of 5 sets, so this stays the same.",
    });
    expect(next(HEAVY, at(85), times(4, 85, 1), LOWER)).toEqual(at(85));
    expect(next(HEAVY, at(85), [], LOWER)).toEqual(at(85));
  });

  test("a lighter day changes nothing, also when only one set was lighter", () => {
    expect(advance(HEAVY, at(85), times(5, 75, 3), LOWER)).toEqual({
      state: at(85),
      why: "You used less than 85 kg, so this stays the same.",
    });
    expect(next(HEAVY, at(85), [...times(4, 85, 3), set(75, 3)], LOWER)).toEqual(at(85));
    expect(next(HEAVY, at(85), times(5, 75, 1), LOWER)).toEqual(at(85));
  });

  test("warm-ups and lighter sets on top of the plan don't count", () => {
    const warmups = [set(40, 5, true), set(60, 3, true)];
    expect(next(HEAVY, at(85), [...warmups, ...times(3, 85, 3)], LOWER)).toEqual(at(85));
    expect(next(HEAVY, at(85), [...warmups, ...times(5, 85, 3)], LOWER)).toEqual(at(90));
    expect(next(HEAVY, at(85), [...times(5, 85, 3), set(60, 12)], LOWER)).toEqual(at(90));
  });

  test("a set without a number of reps is a missed one", () => {
    expect(next(HEAVY, at(85), [...times(4, 85, 3), set(85, null)], LOWER)).toEqual(
      at(85, { stage: 1 }),
    );
  });

  test("starts again at 90% of the missed weight", () => {
    const last = (kg: number) => at(kg, { stage: 2 });
    expect(next(HEAVY, last(100), oneMissed(HEAVY, last(100)), LOWER)).toEqual(at(90));
    expect(next(HEAVY, last(150), oneMissed(HEAVY, last(150)), LOWER)).toEqual(at(135));
  });

  test("a missed rep counts when the sets after it are lighter", () => {
    const done = [set(90, 3), set(90, 1), ...times(3, 80, 3)];
    expect(advance(HEAVY, at(90), done, LOWER)).toEqual({
      state: at(90, { stage: 1 }),
      why: "You missed a rep. Keep 90 kg and do 6 sets of 2.",
    });
  });

  test("the first five sets at the weight count, and extra ones after them don't", () => {
    const five = times(5, 85, 3);
    expect(next(HEAVY, at(85), [...five, set(85, 1)], LOWER)).toEqual(at(90));
    expect(next(HEAVY, at(85), [...five, set(100, 1)], LOWER)).toEqual(at(90));
    const missed = [...times(4, 85, 3), set(85, 2), set(85, 3)];
    expect(next(HEAVY, at(85), missed, LOWER)).toEqual(at(85, { stage: 1 }));
  });

  test("never goes below the empty bar", () => {
    expect(startState(HEAVY, 15)).toEqual(at(20));
    expect(next(HEAVY, at(20, { stage: 2 }), times(10, 20, 0), UPPER)).toEqual(at(20));
  });
});

describe("the medium lift of GZCLP", () => {
  test("starts at 62% of the one-rep max with 3 x 10", () => {
    const start = startState(MEDIUM, 100);
    expect(start).toEqual(at(72.5));
    expect(setsFor(MEDIUM, start)).toEqual(
      Array.from({ length: 3 }, () => ({ kg: 72.5, reps: 10, orMore: false })),
    );
  });

  test("goes up when every rep is done", () => {
    expect(next(MEDIUM, at(60), times(3, 60, 10), LOWER)).toEqual(at(65));
    expect(next(MEDIUM, at(60), times(3, 60, 10), UPPER)).toEqual(at(62.5));
  });

  test.each([
    ["legs", LOWER],
    ["upper body", UPPER],
  ])("after 3 x 8 and 3 x 6 starts again at the last 3 x 10, %s", (_, lower) => {
    const eights = next(MEDIUM, at(60), oneMissed(MEDIUM, at(60)), lower);
    expect(eights).toEqual(at(60, { stage: 1, firstKg: 60 }));
    expect(shape(MEDIUM, eights)).toBe("3 x 8 at 60");
    const heavier = next(MEDIUM, eights, asPlanned(MEDIUM, eights), lower);
    const sixes = next(MEDIUM, heavier, oneMissed(MEDIUM, heavier), lower);
    expect(sixes).toEqual({ ...heavier, stage: 2, firstKg: 60 });
    expect(shape(MEDIUM, sixes)).toBe(`3 x 6 at ${heavier.kg}`);
    expect(advance(MEDIUM, sixes, oneMissed(MEDIUM, sixes), lower)).toEqual({
      state: at(60),
      why: "Back to 3 sets of 10, with 60 kg.",
    });
  });

  test("starts again where 3 x 10 was missed, and never above the weight just missed", () => {
    const sixes = at(80, { stage: 2, firstKg: 60 });
    expect(next(MEDIUM, sixes, oneMissed(MEDIUM, sixes), LOWER)).toEqual(at(60));
    expect(next(MEDIUM, sixes, oneMissed(MEDIUM, sixes), UPPER)).toEqual(at(60));
    const lighter = at(55, { stage: 2, firstKg: 60 });
    expect(next(MEDIUM, lighter, oneMissed(MEDIUM, lighter), LOWER)).toEqual(at(50));
  });

  test("an unfinished lift and a lighter day change nothing", () => {
    const eights = at(60, { stage: 1, firstKg: 60 });
    expect(next(MEDIUM, eights, times(2, 60, 8), LOWER)).toEqual(eights);
    expect(next(MEDIUM, eights, times(3, 52.5, 8), LOWER)).toEqual(eights);
  });
});

describe("the small lift of GZCLP", () => {
  test("has no weight until the first workout, and then keeps the one you used", () => {
    const start = startState(SMALL, 100);
    expect(start).toEqual(at(0));
    expect(setsFor(SMALL, at(30))).toEqual([
      { kg: 30, reps: 15, orMore: false },
      { kg: 30, reps: 15, orMore: false },
      { kg: 30, reps: 15, orMore: true },
    ]);
    expect(next(SMALL, start, times(3, 30, 15), UPPER)).toEqual(at(30));
    expect(next(SMALL, at(30), times(3, 25, 15), UPPER)).toEqual(at(25));
  });

  test("goes up 2.5 kg at 25 reps on the last set and not at 24", () => {
    const upTo = (reps: number) => [set(30, 15), set(30, 15), set(30, reps)];
    expect(advance(SMALL, at(30), upTo(25), LOWER)).toEqual({
      state: at(32.5),
      why: "You did 25 on the last set, so the weight goes up to 32.5 kg.",
    });
    expect(advance(SMALL, at(30), upTo(24), LOWER)).toEqual({
      state: at(30),
      why: "The weight goes up when you reach 25 on the last set.",
    });
    expect(next(SMALL, at(30), [set(30, 25), set(30, 15), set(30, 15)], LOWER)).toEqual(at(30));
  });

  test("extra sets don't count, before or after the three at the weight", () => {
    const three = [set(30, 15), set(30, 15), set(30, 25)];
    expect(next(SMALL, at(30), [...times(3, 30, 15), set(10, 20)], UPPER)).toEqual(at(30));
    expect(next(SMALL, at(30), [...times(3, 30, 15), set(40, 5)], UPPER)).toEqual(at(30));
    expect(next(SMALL, at(30), [...times(3, 30, 15), set(30, 25)], UPPER)).toEqual(at(30));
    expect(next(SMALL, at(30), [...three, set(10, 20)], UPPER)).toEqual(at(32.5));
    expect(next(SMALL, at(30), [set(10, 20), ...three], UPPER)).toEqual(at(32.5));
    expect(next(SMALL, at(30), [...times(3, 25, 15), set(10, 20)], UPPER)).toEqual(at(25));
  });

  test("sets without a weight change nothing, also with 25 reps", () => {
    expect(advance(SMALL, at(30), times(3, 0, 15), UPPER)).toEqual({
      state: at(30),
      why: "The last set has no weight, so this stays the same.",
    });
    expect(next(SMALL, at(30), times(3, 0, 25), UPPER)).toEqual(at(30));
    expect(next(SMALL, at(0), times(3, 0, 25), UPPER)).toEqual(at(0));
  });

  test("an unfinished lift changes nothing, but gives the first weight", () => {
    expect(next(SMALL, at(30), [set(30, 15), set(30, 25)], UPPER)).toEqual(at(30));
    expect(next(SMALL, at(30), [set(20, 15)], UPPER)).toEqual(at(30));
    expect(next(SMALL, at(0), [set(30, 15)], UPPER)).toEqual(at(30));
    expect(next(SMALL, at(0), [], UPPER)).toEqual(at(0));
  });
});

describe("5/3/1", () => {
  test("starts with 90% of the one-rep max as the training weight", () => {
    expect(startState(FSL, 100)).toEqual(at(105));
  });

  test("week 1 to 3 have the weights of the program, and then the training weight goes up", () => {
    const weeks = [0, 1, 2].map((week) => at(100, { week }));
    expect(weeks.map((week) => mainKg(FSL, week))).toEqual([
      [65, 75, 85],
      [70, 80, 90],
      [75, 85, 95],
    ]);
    const reps = weeks.map((week) =>
      setsFor(FSL, week)
        .slice(0, 3)
        .map((each) => `${each.reps}${each.orMore ? "+" : ""}`),
    );
    expect(reps).toEqual([
      ["5", "5", "5+"],
      ["3", "3", "3+"],
      ["5", "3", "1+"],
    ]);
    const third = at(100, { week: 2 });
    expect(advance(FSL, third, asPlanned(FSL, third), UPPER)).toEqual({
      state: at(102.5),
      why: "A new round starts, with 2.5 kg more on your training weight.",
    });
    expect(next(FSL, third, asPlanned(FSL, third), LOWER)).toEqual(at(105));
  });

  test("the back-off sets repeat the first weight, or are 5 x 10 in Boring But Big", () => {
    const backOff = (lift: ProgramLift, week: number) => setsFor(lift, at(100, { week })).slice(3);
    const five = (kg: number, reps: number) =>
      Array.from({ length: 5 }, () => ({ kg, reps, orMore: false }));
    expect([0, 1, 2].map((week) => backOff(FSL, week))).toEqual([
      five(65, 5),
      five(70, 5),
      five(75, 5),
    ]);
    expect(backOff({ kind: "w531" }, 0)).toEqual(five(65, 5));
    expect([0, 1, 2, 3].map((week) => backOff(BBB, week))).toEqual([
      five(55, 10),
      five(55, 10),
      five(55, 10),
      five(45, 10),
    ]);
  });

  test("Boring But Big has a lighter fourth week before the training weight goes up", () => {
    const third = at(100, { week: 2 });
    const fourth = advance(BBB, third, asPlanned(BBB, third), UPPER);
    expect(fourth).toEqual({ state: at(100, { week: 3 }), why: "Next is week 4, a lighter one." });
    expect(setsFor(BBB, fourth.state).slice(0, 3)).toEqual([
      { kg: 40, reps: 5, orMore: false },
      { kg: 50, reps: 5, orMore: false },
      { kg: 60, reps: 5, orMore: false },
    ]);
    const after = next(BBB, fourth.state, asPlanned(BBB, fourth.state), UPPER);
    expect(after).toEqual(at(102.5));
  });

  test("missed reps don't hold the program back", () => {
    expect(advance(FSL, at(100), oneMissed(FSL, at(100)), LOWER)).toEqual({
      state: at(100, { week: 1 }),
      why: "Next is week 2.",
    });
    expect(next(FSL, at(100), [set(65, 5), set(75, 5), set(85, 3)], LOWER).week).toBe(1);
  });

  describe("a round with missed weeks", () => {
    /** One round, with one rep too few in the heaviest set of the given weeks. */
    const round = (lift: ProgramLift, kg: number, missedWeeks: number[]): LoggedSet[][] =>
      (lift.back === "bbb" ? [0, 1, 2, 3] : [0, 1, 2]).map((week) =>
        asPlanned(lift, at(kg, { week })).map((each, i) =>
          i === 2 && missedWeeks.includes(week) ? { ...each, reps: (each.reps ?? 0) - 1 } : each,
        ),
      );
    /** The last step of the round, with its sentence. */
    const end = (lift: ProgramLift, kg: number, missedWeeks: number[], lower: boolean) => {
      const weeks = round(lift, kg, missedWeeks);
      const before = replay(lift, at(kg), weeks.slice(0, -1), lower);
      return advance(lift, before, weeks.at(-1) ?? [], lower);
    };

    test.each([[[0]], [[1]], [[2]], [[0, 2]]])("keeps the training weight, weeks %j", (missed) => {
      const stays = {
        state: at(100, { missedRounds: 1 }),
        why: "You missed a rep this round, so your training weight stays at 100 kg.",
      };
      expect(end(FSL, 100, missed, LOWER)).toEqual(stays);
      expect(end(BBB, 100, missed, UPPER)).toEqual(stays);
    });

    test("takes three steps off when all three weeks were missed", () => {
      expect(end(FSL, 95, [0, 1, 2], UPPER)).toEqual({
        state: at(87.5),
        why: "Start again a little lighter, with a training weight of 87.5 kg.",
      });
      expect(end(FSL, 100, [0, 1, 2], LOWER).state).toEqual(at(85));
      expect(end(BBB, 100, [0, 1, 2], LOWER).state).toEqual(at(85));
    });

    test("never goes below the empty bar", () => {
      expect(end(FSL, 25, [0, 1, 2], LOWER).state).toEqual(at(20));
      const weeks = [0, 1, 2].map(() => times(3, 20, 0));
      const before = replay(FSL, at(20), weeks.slice(0, 2), LOWER);
      expect(advance(FSL, before, weeks[2] ?? [], LOWER)).toEqual({
        state: at(20),
        why: "Start again with a training weight of 20 kg.",
      });
    });

    test("the next round starts without the old misses", () => {
      const rounds = [...round(FSL, 100, [0, 1]), ...round(FSL, 100, [])];
      expect(replay(FSL, at(100), rounds, LOWER)).toEqual(at(105));
    });

    test("a round without a miss sets the count of missed rounds back to zero", () => {
      const rounds = [...round(FSL, 100, [0]), ...round(FSL, 100, []), ...round(FSL, 102.5, [0])];
      expect(replay(FSL, at(100), rounds, UPPER)).toEqual(at(102.5, { missedRounds: 1 }));
    });

    test.each([
      ["FSL", FSL, 3],
      ["Boring But Big", BBB, 4],
    ])(
      "two in a row take three steps off, over 40 weeks with one missed in each round, %s",
      (_, lift, length) => {
        let state = at(200);
        const history: LoggedSet[][] = [];
        const roundEnds: number[] = [];
        for (let week = 0; week < 40; week += 1) {
          const done = asPlanned(lift, state).map((each, i) =>
            i === 2 && state.week === 0 ? { ...each, reps: (each.reps ?? 0) - 1 } : each,
          );
          history.push(done);
          state = next(lift, state, done, LOWER);
          expect(replay(lift, at(200), history, LOWER)).toEqual(state);
          if (state.week === 0) roundEnds.push(state.kg);
        }
        expect(roundEnds).toHaveLength(Math.floor(40 / length));
        expect(roundEnds.slice(0, 6)).toEqual([200, 185, 185, 170, 170, 155]);
      },
    );

    test("the lighter fourth week can't be missed", () => {
      expect(end(BBB, 100, [3], UPPER).state).toEqual(at(102.5));
      expect(end(BBB, 100, [0, 1, 3], UPPER).state).toEqual(at(100, { missedRounds: 1 }));
    });

    test("only the last main set counts", () => {
      const weeks = round(FSL, 100, []).map((sets) =>
        sets.map((each, i) => (i === 2 ? each : { ...each, reps: 1 })),
      );
      expect(replay(FSL, at(100), weeks, UPPER)).toEqual(at(102.5));
    });

    test("a heavier extra set and a lighter day are no miss", () => {
      const weeks = round(FSL, 100, []);
      const extra = weeks.map((sets) => [...sets, set(100, 1)]);
      expect(replay(FSL, at(100), extra, UPPER)).toEqual(at(102.5));
      const light = [set(57.5, 5), set(67.5, 5), set(75, 2)];
      expect(replay(FSL, at(100), [light, ...weeks], UPPER)).toEqual(at(102.5));
    });
  });

  test("a lighter day stays in the same week", () => {
    const lighter = [set(57.5, 5), set(67.5, 5), set(75, 5)];
    expect(advance(FSL, at(100), lighter, LOWER)).toEqual({
      state: at(100),
      why: "You used less than planned, so this stays the same.",
    });
    expect(next(FSL, at(100), [set(65, 5), set(75, 5), set(80, 5)], LOWER)).toEqual(at(100));
    expect(next(FSL, at(100), [...lighter, ...times(5, 65, 5)], LOWER)).toEqual(at(100));
  });

  test("the three main sets count, and the back-off sets can be left out", () => {
    expect(advance(FSL, at(100), [set(65, 5), set(75, 5)], LOWER)).toEqual({
      state: at(100),
      why: "You did 2 of the 3 main sets, so this stays the same.",
    });
    expect(next(FSL, at(100), asPlanned(FSL, at(100)).slice(0, 3), LOWER).week).toBe(1);
    const warmups = [set(40, 5, true), set(50, 5, true), set(60, 3, true)];
    expect(next(FSL, at(100), [...warmups, set(65, 5)], LOWER)).toEqual(at(100));
  });

  test("an extra light set before the main ones doesn't make it a lighter day", () => {
    const done = [set(40, 5), ...asPlanned(FSL, at(100))];
    expect(next(FSL, at(100), done, LOWER).week).toBe(1);
  });
});

describe("5/3/1 when a lift comes more than once a week", () => {
  const lift = FSL;
  const twice = 2;
  /** The workout with one rep too few in the heaviest set. */
  const topMissed = (l: ProgramLift, state: ProgramState): LoggedSet[] =>
    asPlanned(l, state).map((each, i) =>
      i === 2 ? { ...each, reps: (each.reps ?? 0) - 1 } : each,
    );
  const planned = (state: ProgramState) =>
    advance(lift, state, asPlanned(lift, state), LOWER, twice);
  const missed = (state: ProgramState) =>
    advance(lift, state, topMissed(lift, state), LOWER, twice);

  test("three weeks of 5/3/1 for beginners", () => {
    const lifts = {
      squat: { lower: LOWER, perWeek: 2, state: at(100) },
      bench: { lower: UPPER, perWeek: 2, state: at(80) },
      deadlift: { lower: LOWER, perWeek: 1, state: at(120) },
      press: { lower: UPPER, perWeek: 1, state: at(50) },
    };
    type Name = keyof typeof lifts;
    const week: Name[][] = [
      ["squat", "bench"],
      ["deadlift", "press"],
      ["bench", "squat"],
    ];
    const lines = [...week, ...week, ...week].map((workout) =>
      workout.map((name) => {
        const each = lifts[name];
        const sets = setsFor(FSL, each.state);
        const main = sets.slice(0, 3).map((s) => `${s.kg}x${s.reps}${s.orMore ? "+" : ""}`);
        const back = sets.slice(3).map((s) => s.kg);
        expect(back).toEqual(Array.from({ length: 5 }, () => sets[0]?.kg));
        const done = asPlanned(FSL, each.state);
        each.state = advance(FSL, each.state, done, each.lower, each.perWeek).state;
        const { kg, week: after, times: count } = each.state;
        return `${name} ${main.join(" ")}, then ${kg} kg, week ${after + 1}, ${count} done`;
      }),
    );
    expect(lines).toEqual([
      [
        "squat 65x5 75x5 85x5+, then 100 kg, week 1, 1 done",
        "bench 52.5x5 60x5 67.5x5+, then 80 kg, week 1, 1 done",
      ],
      [
        "deadlift 77.5x5 90x5 102.5x5+, then 120 kg, week 2, 0 done",
        "press 32.5x5 37.5x5 42.5x5+, then 50 kg, week 2, 0 done",
      ],
      [
        "bench 52.5x5 60x5 67.5x5+, then 80 kg, week 2, 0 done",
        "squat 65x5 75x5 85x5+, then 100 kg, week 2, 0 done",
      ],
      [
        "squat 70x3 80x3 90x3+, then 100 kg, week 2, 1 done",
        "bench 55x3 65x3 72.5x3+, then 80 kg, week 2, 1 done",
      ],
      [
        "deadlift 85x3 95x3 107.5x3+, then 120 kg, week 3, 0 done",
        "press 35x3 40x3 45x3+, then 50 kg, week 3, 0 done",
      ],
      [
        "bench 55x3 65x3 72.5x3+, then 80 kg, week 3, 0 done",
        "squat 70x3 80x3 90x3+, then 100 kg, week 3, 0 done",
      ],
      [
        "squat 75x5 85x3 95x1+, then 100 kg, week 3, 1 done",
        "bench 60x5 67.5x3 75x1+, then 80 kg, week 3, 1 done",
      ],
      [
        "deadlift 90x5 102.5x3 115x1+, then 125 kg, week 1, 0 done",
        "press 37.5x5 42.5x3 47.5x1+, then 52.5 kg, week 1, 0 done",
      ],
      [
        "bench 60x5 67.5x3 75x1+, then 82.5 kg, week 1, 0 done",
        "squat 75x5 85x3 95x1+, then 105 kg, week 1, 0 done",
      ],
    ]);
  });

  test("says what comes after each workout", () => {
    const why = (week: number, count: number, perWeek: number, l = FSL) => {
      const state = at(100, { week, times: count });
      return advance(l, state, asPlanned(l, state), LOWER, perWeek).why;
    };
    expect(why(0, 0, 2)).toBe("Same week once more, then week 2.");
    expect(why(0, 1, 2)).toBe("Next is week 2.");
    expect(why(2, 0, 2)).toBe("Same week once more, then a new round.");
    expect(why(2, 0, 2, BBB)).toBe("Same week once more, then week 4.");
    expect(why(3, 0, 2, BBB)).toBe("Same week once more, then a new round.");
    expect(why(0, 0, 3)).toBe("Same week 2 more times, then week 2.");
    expect(why(0, 1, 3)).toBe("Same week once more, then week 2.");
  });

  test.each([
    ["first", missed, planned],
    ["second", planned, missed],
    ["first and second", missed, missed],
  ])("a missed rep in the %s workout makes one missed week", (_, one, two) => {
    const week = (state: ProgramState) => two(one(state).state);
    const first = week(at(100)).state;
    expect(first).toEqual(at(100, { week: 1, stage: 1 }));
    const second = week(first).state;
    expect(second).toEqual(at(100, { week: 2, stage: 2 }));
    // Two of three weeks keep the training weight, and all three take three steps off
    expect(planned(planned(second).state)).toEqual({
      state: at(100, { missedRounds: 1 }),
      why: "You missed a rep this round, so your training weight stays at 100 kg.",
    });
    expect(week(second).state).toEqual(at(85));
  });

  test("a week with three workouts counts once when the first and the third have a missed rep", () => {
    const one = advance(lift, at(100), topMissed(lift, at(100)), LOWER, 3).state;
    const two = advance(lift, one, asPlanned(lift, one), LOWER, 3).state;
    expect(two).toEqual(at(100, { times: 2, stage: 1, weekMissed: true }));
    const three = advance(lift, two, topMissed(lift, two), LOWER, 3).state;
    expect(three).toEqual(at(100, { week: 1, stage: 1 }));
  });

  test("a missed rep in the lighter fourth week doesn't count", () => {
    const fourth = at(100, { week: 3 });
    const once = next(BBB, fourth, topMissed(BBB, fourth), LOWER);
    expect(once).toEqual(at(105));
    const first = advance(BBB, fourth, topMissed(BBB, fourth), LOWER, twice).state;
    expect(first).toEqual(at(100, { week: 3, times: 1 }));
    expect(advance(BBB, first, topMissed(BBB, first), LOWER, twice).state).toEqual(at(105));
  });

  test.each([[at(100, { times: 1 })], [at(100, { times: 1, stage: 1, weekMissed: true })]])(
    "an unfinished or lighter second workout changes nothing",
    (state) => {
      const short = asPlanned(lift, state).slice(0, 2);
      const light = asPlanned(lift, state).map((each) => ({ ...each, kg: each.kg * 0.9 }));
      expect(advance(lift, state, short, LOWER, twice)).toEqual({
        state,
        why: "You did 2 of the 3 main sets, so this stays the same.",
      });
      expect(advance(lift, state, light, LOWER, twice)).toEqual({
        state,
        why: "You used less than planned, so this stays the same.",
      });
    },
  );

  test("a plan that goes from two to one moves the week on with the next workout", () => {
    const { state } = planned(at(100));
    expect(state).toEqual(at(100, { times: 1 }));
    expect(advance(lift, state, asPlanned(lift, state), LOWER, 1)).toEqual({
      state: at(100, { week: 1 }),
      why: "Next is week 2.",
    });
    const afterMiss = missed(at(100)).state;
    expect(next(lift, afterMiss, topMissed(lift, afterMiss), LOWER)).toEqual(
      at(100, { week: 1, stage: 1 }),
    );
  });

  test("GZCLP doesn't change", () => {
    for (const l of [HEAVY, MEDIUM, SMALL]) {
      for (const done of [asPlanned(l, at(60)), oneMissed(l, at(60))]) {
        expect(advance(l, at(60), done, LOWER, 3)).toEqual(advance(l, at(60), done, LOWER));
      }
    }
  });

  test.each([1, 2, 3])(
    "replay is the same as one by one, 5,000 histories, %i a week",
    (perWeek) => {
      let seed = perWeek;
      /** A whole number from 0 to `below` - 1, the same in every run. */
      const random = (below: number): number => {
        seed = (seed * 48271) % 2147483647;
        return seed % below;
      };
      // One comparison at the end, because `expect` is slow in a loop
      const wrong: string[] = [];
      for (let run = 0; run < 5000; run += 1) {
        const l = random(2) === 0 ? FSL : BBB;
        const lower = random(2) === 0;
        const start = at(20 + 2.5 * random(60));
        const weeks = l === BBB ? 4 : 3;
        const history: LoggedSet[][] = [];
        let state = start;
        let complete = 0;
        for (let length = random(30); length > 0; length -= 1) {
          const sets = asPlanned(l, state);
          const kind = random(5);
          const isShort = kind === 0;
          const done = isShort ? sets.slice(0, 2) : kind === 1 ? topMissed(l, state) : sets;
          if (!isShort) complete += 1;
          history.push(done);
          state = advance(l, state, done, lower, perWeek).state;
          // Only complete workouts move the week on, and a miss doesn't hold it back
          const week = Math.floor(complete / perWeek) % weeks;
          if (state.week !== week || state.times !== complete % perWeek) {
            wrong.push(`history ${run}: week or times after workout ${history.length}`);
          }
        }
        const oneByOne = JSON.stringify(state);
        if (JSON.stringify(replay(l, start, history, lower, perWeek)) !== oneByOne) {
          wrong.push(`history ${run}: replay`);
        }
        if (perWeek === 1 && JSON.stringify(replay(l, start, history, lower)) !== oneByOne) {
          wrong.push(`history ${run}: replay without perWeek`);
        }
      }
      expect(wrong.slice(0, 5)).toEqual([]);
    },
  );
});

describe("timesPerWeek", () => {
  const routine = (id: string, lifts: [key: string, program: ProgramLift | null][]): Routine => ({
    id,
    name: id,
    folder: null,
    sport: "lift",
    exercises: lifts.map(([key, program]) => ({
      catalogId: key.startsWith("own") ? null : key,
      ownId: key.startsWith("own") ? key : null,
      name: key,
      muscles: null,
      sets: 3,
      restSeconds: 120,
      timed: false,
      repsMin: 5,
      repsMax: 5,
      stepKg: 2.5,
      supersetGroup: null,
      program,
    })),
  });
  const swim: Routine = { id: "swim", name: "Swim", folder: null, sport: "swim", parts: [] };
  const plan = [
    routine("a", [
      ["squat", FSL],
      ["bench", FSL],
    ]),
    routine("b", [
      ["deadlift", FSL],
      ["press", FSL],
      ["own-1", FSL],
    ]),
    swim,
    routine("c", [
      ["bench", FSL],
      ["squat", BBB],
      ["deadlift", null],
      ["press", HEAVY],
      ["own-1", FSL],
    ]),
  ];

  test("counts the workouts with this lift as 5/3/1", () => {
    const keys = ["squat", "bench", "deadlift", "press", "own-1"];
    expect(keys.map((key) => timesPerWeek(key, plan))).toEqual([2, 2, 1, 1, 2]);
  });

  test("is one for a lift that stands twice in the same workout", () => {
    const twiceInOne = routine("a", [
      ["squat", FSL],
      ["squat", FSL],
    ]);
    expect(timesPerWeek("squat", [twiceInOne])).toBe(1);
  });

  test("is at least one", () => {
    expect(timesPerWeek("row", plan)).toBe(1);
    expect(timesPerWeek("squat", [])).toBe(1);
  });
});

describe("replay", () => {
  /** Some workouts done well, some missed, unfinished or lighter. */
  const history = (lift: ProgramLift, start: ProgramState, lower: boolean) => {
    const kinds = ["planned", "missed", "planned", "short", "missed", "light", "missed", "planned"];
    const workouts: LoggedSet[][] = [];
    const states = [start];
    for (const kind of kinds) {
      const state = states.at(-1) ?? start;
      const planned = asPlanned(lift, state);
      const done =
        kind === "missed"
          ? oneMissed(lift, state)
          : kind === "short"
            ? planned.slice(0, 2)
            : kind === "light"
              ? planned.map((each) => ({ ...each, kg: each.kg * 0.9 }))
              : planned;
      workouts.push(done);
      states.push(next(lift, state, done, lower));
    }
    return { workouts, states };
  };

  test.each([
    ["GZCLP heavy", HEAVY],
    ["GZCLP medium", MEDIUM],
    ["GZCLP small", SMALL],
    ["5/3/1", FSL],
    ["Boring But Big", BBB],
  ])("gives the same state as one workout at a time, %s", (_, lift) => {
    const start = lift.kind === "t3" ? at(30) : startState(lift, 100);
    const { workouts, states } = history(lift, start, LOWER);
    states.forEach((state, count) => {
      expect(replay(lift, start, workouts.slice(0, count), LOWER)).toEqual(state);
    });
  });

  test("a deleted workout is taken back", () => {
    const start = at(85);
    const good = times(5, 85, 3);
    const missed = [...times(4, 90, 3), set(90, 2)];
    expect(replay(HEAVY, start, [good, missed], LOWER)).toEqual(at(90, { stage: 1 }));
    expect(replay(HEAVY, start, [good], LOWER)).toEqual(at(90));
    // Without the first workout, 90 kg was more than the 85 kg of the plan
    expect(replay(HEAVY, start, [missed], LOWER)).toEqual(at(85, { stage: 1 }));
    expect(start).toEqual(at(85));
  });

  test("each lift counts its own weeks", () => {
    const start = at(100);
    const weeks = [0, 1, 2].map((week) => asPlanned(FSL, at(100, { week })));
    expect(replay(FSL, start, weeks, UPPER)).toEqual(at(102.5));
    expect(replay(FSL, start, weeks.slice(0, 2), LOWER)).toEqual(at(100, { week: 2 }));
  });
});

test("the weights stay right over twelve weeks", () => {
  const heavy: number[] = [];
  let state = startState(HEAVY, 100);
  for (let week = 0; week < 12; week += 1) {
    heavy.push(state.kg);
    state = next(HEAVY, state, asPlanned(HEAVY, state), UPPER);
  }
  expect(heavy).toEqual([85, 87.5, 90, 92.5, 95, 97.5, 100, 102.5, 105, 107.5, 110, 112.5]);

  const top: number[] = [];
  state = at(100);
  for (let week = 0; week < 12; week += 1) {
    top.push(mainKg(FSL, state)[2] ?? 0);
    state = next(FSL, state, asPlanned(FSL, state), UPPER);
  }
  // The training weight is 100, 102.5, 105 and 107.5 kg
  expect(top).toEqual([85, 90, 95, 87.5, 92.5, 97.5, 90, 95, 100, 92.5, 97.5, 102.5]);
});

describe("a lifter whose strength stays below the start weight", () => {
  /** Every rep up to `canKg`. Above it one rep is missed, and the sets after it are that light. */
  const workout = (lift: ProgramLift, state: ProgramState, canKg: number): LoggedSet[] => {
    let hasMissed = false;
    return setsFor(lift, state).map(({ kg, reps }) => {
      if (hasMissed) return set(Math.min(kg, canKg), reps);
      hasMissed = kg > canKg;
      return set(kg, hasMissed ? reps - 1 : reps);
    });
  };

  test.each([
    ["GZCLP medium", MEDIUM],
    ["5/3/1", FSL],
  ])("gets less weight until it can be done, never below the empty bar, %s", (_, lift) => {
    for (const canKg of [60, 10]) {
      let state = startState(lift, 100);
      for (let week = 0; week < 40; week += 1) {
        state = next(lift, state, workout(lift, state, canKg), LOWER);
        expect(state.kg).toBeGreaterThanOrEqual(20);
      }
      const heaviest = Math.max(...setsFor(lift, state).map(({ kg }) => kg));
      // At most one step above what can be done, or the empty bar
      expect(heaviest).toBeLessThanOrEqual(Math.max(20, canKg + 5));
    }
  });
});
