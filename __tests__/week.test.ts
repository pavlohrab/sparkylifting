import { byId } from "../src/catalog/types";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine } from "../src/core/routineTypes";
import { missingMuscles, nextRoutine, plannedWeek, withoutRoutine } from "../src/core/week";
import type { Plan, TodayChoice } from "../src/core/week";

type Done = { routineId: string | null; date: string };

const lift = (id: string, ...exercises: string[]): Routine => ({
  id,
  name: id,
  folder: null,
  sport: "lift",
  exercises: exercises.map((each) => routineExercise(byId(each)!)),
});
/** 3 sets of bench: chest 3, front delts 1.5 and triceps 1.5. */
const push = lift("push", "barbell-bench-press");
const swim: Routine = { id: "swim", name: "swim", folder: null, sport: "swim", parts: [] };

const START = "2026-06-01"; // A Monday
const plan = (more: Partial<Plan> = {}): Plan => ({
  start: START,
  order: ["push", "pull", "legs"],
  daysPerWeek: 3,
  mode: "in-order",
  weekday: {},
  ...more,
});
/** Monday, Wednesday and Friday. */
const fixed = (more: Partial<Plan> = {}): Plan =>
  plan({ mode: "fixed", weekday: { push: 1, pull: 3, legs: 5 }, ...more });

const done = (date: string, routineId: string | null): Done => ({ date, routineId });
const inOrder = (routineId: string) => ({ routineId, weekday: null });
/** Every routine that a plan here names, so none counts as deleted. */
const ALL = "push pull legs swim arms a b c d e 0 1 2 3 4 5 6".split(" ").map((id) => ({ id }));

describe("plannedWeek", () => {
  it("counts two routines twice at 4 days a week", () => {
    const four = plan({ order: ["push", "also"], daysPerWeek: 4 });
    expect(plannedWeek(four, [push, lift("also", "barbell-bench-press")])).toEqual({
      chest: 12,
      "front-delts": 6,
      triceps: 6,
    });
  });

  it.each([
    [1, 1],
    [2, 2],
    [7, 7],
  ])("spreads three routines over %s days a week", (daysPerWeek, chest) => {
    const routines = [push, lift("pull"), lift("legs")];
    expect(plannedWeek(plan({ daysPerWeek }), routines).chest).toBe(chest);
  });

  it("rounds to half a set", () => {
    const five = plan({ order: ["push", "pull", "legs"], daysPerWeek: 5 });
    expect(plannedWeek(five, [push, lift("pull"), lift("legs")])).toEqual({
      chest: 5,
      "front-delts": 2.5,
      triceps: 2.5,
    });
  });

  it("leaves out a routine that is gone and one outside the plan", () => {
    const routines = [push, lift("other", "barbell-bench-press")];
    expect(plannedWeek(plan({ daysPerWeek: 2 }), routines).chest).toBe(6);
  });

  it("gives a swim its day, but no sets", () => {
    const both = plan({ order: ["push", "swim"], daysPerWeek: 4 });
    expect(plannedWeek(both, [push, swim]).chest).toBe(6);
  });

  it("counts a routine with a fixed day once a week", () => {
    expect(plannedWeek(fixed({ daysPerWeek: 6 }), [push]).chest).toBe(3);
  });

  it("counts a routine with a fixed day once, also when the order has it twice", () => {
    expect(plannedWeek(fixed({ order: ["push", "push"] }), [push]).chest).toBe(3);
  });

  it("counts nothing without routines", () => {
    expect(plannedWeek(plan({ order: [] }), [push])).toEqual({});
    expect(plannedWeek(plan(), [])).toEqual({});
  });
});

describe("missingMuscles", () => {
  it("names the watched muscles with too few sets, in their order", () => {
    const one = plan({ order: ["push"], daysPerWeek: 2 });
    expect(missingMuscles(one, [push], ["quads", "triceps", "chest"], 4)).toEqual([
      "quads",
      "triceps",
    ]);
  });

  it("is happy with exactly enough", () => {
    const one = plan({ order: ["push"], daysPerWeek: 2 });
    expect(missingMuscles(one, [push], ["chest"], 6)).toEqual([]);
  });
});

describe("nextRoutine in order", () => {
  const next = (history: Done[], today = "2026-06-10", choice: TodayChoice | null = null) =>
    nextRoutine(plan(), history, today, choice, ALL);
  const all = [done("2026-06-01", "push"), done("2026-06-03", "pull"), done("2026-06-05", "legs")];

  it("starts with the first and comes back to it after the last", () => {
    expect([0, 1, 2, 3].map((count) => next(all.slice(0, count)))).toEqual(
      ["push", "pull", "legs", "push"].map(inOrder),
    );
  });

  it("doesn't change after missed days", () => {
    expect(next(all.slice(0, 1), "2026-06-02")).toEqual(inOrder("pull"));
    expect(next(all.slice(0, 1), "2027-02-20")).toEqual(inOrder("pull"));
  });

  it("isn't moved by a workout outside the plan", () => {
    const others = [done("2026-06-02", null), done("2026-06-03", "arms")];
    expect(next([...all.slice(0, 1), ...others])).toEqual(inOrder("pull"));
  });

  it("is moved only by the routine that was next", () => {
    const choice = { date: "2026-06-01", routineId: "pull" };
    expect(next([], "2026-06-01", choice)).toEqual(inOrder("pull"));
    const after = [done("2026-06-01", "pull")];
    expect(next(after, "2026-06-01", choice)).toEqual(inOrder("push"));
    expect(next(after, "2026-06-02", choice)).toEqual(inOrder("push"));
  });

  it("ignores a choice from yesterday", () => {
    const choice = { date: "2026-06-01", routineId: "pull" };
    expect(next([], "2026-06-02", choice)).toEqual(inOrder("push"));
  });

  it("takes a choice outside the plan", () => {
    const choice = { date: "2026-06-01", routineId: "arms" };
    expect(next([], "2026-06-01", choice)).toEqual(inOrder("arms"));
  });

  it("doesn't count workouts before the start", () => {
    expect(next([done("2026-05-31", "push")])).toEqual(inOrder("push"));
  });

  it("takes the history in any order, also within a day", () => {
    expect(next([...all.slice(0, 2)].reverse())).toEqual(inOrder("legs"));
    const sameDay = [done("2026-06-01", "pull"), done("2026-06-01", "push")];
    expect(next(sameDay)).toEqual(inOrder("legs"));
    expect(next([...sameDay].reverse())).toEqual(inOrder("legs"));
  });

  it("follows an order that has a routine twice", () => {
    const twice = plan({ order: ["push", "pull", "push", "legs"] });
    const history = [...all.slice(0, 2), done("2026-06-05", "push")];
    expect(nextRoutine(twice, history, "2026-06-06", null, ALL)).toEqual(inOrder("legs"));
  });

  it("goes on over the end of a year and 29 February", () => {
    const from = plan({ start: "2027-12-30" });
    const history = [done("2028-02-29", "pull"), done("2027-12-31", "push")];
    expect(nextRoutine(from, history, "2028-03-01", null, ALL)).toEqual(inOrder("legs"));
  });

  it("gives null for an empty order", () => {
    expect(nextRoutine(plan({ order: [] }), all, "2026-06-10", null, ALL)).toBeNull();
    expect(nextRoutine(fixed({ order: [] }), all, "2026-06-10", null, ALL)).toBeNull();
  });

  it("needs the routines, so a deleted one never comes next", () => {
    // @ts-expect-error routines is required
    expect(() => nextRoutine(plan(), [], START, null)).toThrow();
    expect(nextRoutine(plan(), [], START, null, [{ id: "pull" }])).toEqual(inOrder("pull"));
  });

  it("leaves out a routine that is gone", () => {
    const left = [{ id: "push" }, { id: "legs" }];
    const choice = { date: "2026-06-02", routineId: "pull" };
    expect(nextRoutine(plan(), all.slice(0, 1), "2026-06-02", choice, left)).toEqual(
      inOrder("legs"),
    );
    expect(nextRoutine(plan(), [], "2026-06-02", null, [])).toBeNull();
  });
});

describe("nextRoutine on fixed days", () => {
  const next = (today: string, history: Done[] = [], choice: TodayChoice | null = null) =>
    nextRoutine(fixed(), history, today, choice, ALL);

  it("gives the routine of today, or the next one after today", () => {
    expect(next("2026-06-01")).toEqual({ routineId: "push", weekday: 1 });
    expect(next("2026-06-04")).toEqual({ routineId: "legs", weekday: 5 });
    expect(next("2026-06-06")).toEqual({ routineId: "push", weekday: 1 });
  });

  it("skips a missed workout", () => {
    expect(next("2026-06-02")).toEqual({ routineId: "pull", weekday: 3 });
  });

  it("goes on once today's workout is done", () => {
    const history = [done("2026-06-01", "push")];
    expect(next("2026-06-01", history)).toEqual({ routineId: "pull", weekday: 3 });
    expect(next("2026-06-08", history)).toEqual({ routineId: "push", weekday: 1 });
  });

  it("comes back in a week when there is only one", () => {
    const one = fixed({ order: ["push"] });
    const history = [done("2026-06-01", "push")];
    expect(nextRoutine(one, history, "2026-06-01", null, ALL)).toEqual({
      routineId: "push",
      weekday: 1,
    });
  });

  it("gives two routines on one day one after the other", () => {
    const both = fixed({ order: ["push", "swim", "pull"], weekday: { push: 1, swim: 1, pull: 3 } });
    const history = [done("2026-06-01", "push")];
    expect(nextRoutine(both, history, "2026-06-01", null, ALL)?.routineId).toBe("swim");
  });

  it("takes a choice for today and ignores one from yesterday", () => {
    const choice = { date: "2026-06-01", routineId: "legs" };
    expect(next("2026-06-01", [], choice)).toEqual({ routineId: "legs", weekday: 1 });
    expect(next("2026-06-02", [], choice)).toEqual({ routineId: "pull", weekday: 3 });
    expect(next("2026-06-01", [done("2026-06-01", "legs")], choice)?.routineId).toBe("push");
  });

  it("waits for the start of the plan", () => {
    const later = fixed({ start: "2026-06-04" });
    expect(nextRoutine(later, [], "2026-06-01", null, ALL)).toEqual({
      routineId: "legs",
      weekday: 5,
    });
  });

  it("doesn't take a workout of today for one on the day the plan starts", () => {
    const later = fixed({ start: "2026-06-05" });
    const history = [done("2026-06-04", "legs")];
    expect(nextRoutine(later, history, "2026-06-04", null, ALL)).toEqual({
      routineId: "legs",
      weekday: 5,
    });
  });

  it.each([
    ["2026-03-29", 0], // The clock changes in Europe
    ["2026-10-25", 0],
    ["2026-03-08", 0], // and in the US
    ["2026-12-31", 4],
    ["2027-01-01", 5],
    ["2028-02-29", 2],
    ["2028-03-01", 3],
  ])("knows the weekday of %s", (today, weekday) => {
    const daily = fixed({
      start: "2026-01-01",
      order: ["0", "1", "2", "3", "4", "5", "6"],
      weekday: { 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 },
    });
    expect(nextRoutine(daily, [], today, null, ALL)).toEqual({ routineId: `${weekday}`, weekday });
  });

  it("goes in order while no routine has a day", () => {
    const history = [done("2026-06-01", "push")];
    expect(nextRoutine(fixed({ weekday: {} }), history, "2026-06-01", null, ALL)).toEqual(
      inOrder("pull"),
    );
  });

  it("leaves out a routine that is gone", () => {
    const left = [{ id: "push" }, { id: "legs" }];
    expect(nextRoutine(fixed(), [], "2026-06-02", null, left)).toEqual({
      routineId: "legs",
      weekday: 5,
    });
  });
});

describe("withoutRoutine", () => {
  it("takes it out of the order and the weekdays, and leaves the old plan alone", () => {
    const before = fixed();
    expect(withoutRoutine(before, "pull")).toEqual(
      fixed({ order: ["push", "legs"], weekday: { push: 1, legs: 5 } }),
    );
    expect(before).toEqual(fixed());
  });
});

describe("random weeks", () => {
  const SEED = 16;
  const PLANS = 60;
  const DAYS = 60;
  const ROUTINES = ["a", "b", "c", "d", "e"];

  /** The same numbers on every run (mulberry32). */
  function randomFrom(seed: number) {
    let state = seed;
    const random = () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    };
    const below = (end: number) => Math.floor(random() * end);
    const pick = <T>(list: T[]): T => list[below(list.length)]!;
    const shuffled = <T>(list: T[]): T[] =>
      list
        .map((item) => ({ item, key: random() }))
        .sort((one, other) => one.key - other.key)
        .map(({ item }) => item);
    return { below, pick, shuffled, chance: (share: number) => random() < share };
  }

  const dayAfter = (start: string, days: number) =>
    new Date(Date.parse(`${start}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

  /** Plays the days of one plan, and calls `check` after each day. */
  function play(
    mode: Plan["mode"],
    seed: number,
    check: (day: {
      plan: Plan;
      today: string;
      trained: string[];
      before: string;
      after: string;
    }) => void,
  ) {
    const { below, pick, shuffled, chance } = randomFrom(seed);
    const order = shuffled(ROUTINES).slice(0, 1 + below(ROUTINES.length));
    const weekday = Object.fromEntries(order.map((id) => [id, below(7)]));
    let now = plan({ start: "2027-12-20", mode, order, weekday });
    const history: Done[] = [];
    for (let day = 0; day < DAYS; day++) {
      const today = dayAfter(now.start, day);
      if (now.order.length > 1 && chance(0.02)) now = withoutRoutine(now, pick(now.order));
      const choice = chance(0.2)
        ? { date: chance(0.7) ? today : dayAfter(today, -1), routineId: pick(ROUTINES) }
        : null;
      const ask = (chosen: TodayChoice | null) => {
        const first = nextRoutine(now, history, today, chosen, ALL);
        expect(nextRoutine(now, history, today, chosen, ALL)).toEqual(first);
        expect(nextRoutine(now, shuffled(history), today, chosen, ALL)).toEqual(first);
        return first;
      };
      const before = ask(null)!.routineId;
      const suggested = ask(choice)!.routineId;
      expect(suggested).toBe(choice?.date === today ? choice.routineId : before);

      const trained: string[] = [];
      if (chance(0.6)) trained.push(suggested);
      if (chance(0.15)) trained.push(pick(ROUTINES));
      history.push(...trained.map((id) => done(today, id)));
      if (chance(0.1)) history.push(done(today, null));
      check({ plan: now, today, trained, before, after: ask(null)!.routineId });
    }
  }

  const seeds = Array.from({ length: PLANS }, (_, at) => SEED * 1000 + at);

  it("never skips a routine in order", () => {
    let moved = 0;
    for (const seed of seeds) {
      play("in-order", seed, ({ plan: { order }, trained, before, after }) => {
        // Go on from the one that was next for as long as the person trained it today
        const left = [...trained];
        let at = order.indexOf(before);
        while (left.includes(order[at]!)) {
          left.splice(left.indexOf(order[at]!), 1);
          at = (at + 1) % order.length;
          moved++;
        }
        expect(after).toBe(order[at]);
      });
    }
    expect(moved).toBeGreaterThan(PLANS);
  });

  it("gives the first fixed day that is still to come", () => {
    for (const seed of seeds) {
      play("fixed", seed, ({ plan: { order, weekday }, today, trained, after }) => {
        const daysUntil = (id: string) => {
          const days = (weekday[id]! - new Date(`${today}T12:00:00Z`).getUTCDay() + 7) % 7;
          return days === 0 && trained.includes(id) ? 7 : days;
        };
        const soonest = Math.min(...order.map(daysUntil));
        expect(after).toBe(order.find((id) => daysUntil(id) === soonest));
      });
    }
  });
});
