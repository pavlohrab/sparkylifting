import {
  addExercise,
  addSet,
  changeRest,
  changeSet,
  removeExercise,
  removeSet,
  reorder,
  nextSetId,
  restLeft,
  startRest,
  stopRest,
  superset,
  tick,
  untick,
  type LiveExercise,
  type LiveSession,
  type LiveSet,
} from "../src/core/running";

const START = "2026-12-27T10:00:00.000Z";
/** The time so many seconds after the start. */
const at = (seconds: number) => new Date(Date.parse(START) + seconds * 1000).toISOString();

const set = (id: string, over: Partial<LiveSet> = {}): LiveSet => ({
  id,
  kg: 40,
  reps: 10,
  seconds: null,
  warmup: false,
  meters: null,
  setType: null,
  restSeconds: 120,
  rir: null,
  rpe: null,
  startedAt: null,
  completedAt: null,
  ...over,
});

const exercise = (key: string, sets: LiveSet[], group: number | null = null): LiveExercise => ({
  entryId: `entry-${key}`,
  key,
  name: key,
  supersetGroup: group,
  timed: false,
  stepKg: 2.5,
  last: [],
  sets,
});

/** Every change of this session throws. */
function frozen<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

const session = (...exercises: LiveExercise[]): LiveSession =>
  frozen({ id: "session", name: "Upper body", startedAt: START, exercises, rest: null });

const simple = () =>
  session(
    exercise("bench", [set("b1"), set("b2")]),
    exercise("row", [set("r1", { restSeconds: 90 }), set("r2", { restSeconds: 90 })]),
    exercise("curl", [set("c1")]),
  );

const paired = () =>
  session(
    exercise("bench", [set("b1"), set("b2")], 1),
    exercise("row", [set("r1"), set("r2")], 1),
    exercise("curl", [set("c1")]),
  );

const keysOf = (s: LiveSession) => s.exercises.map((e) => e.key);
const groupsOf = (s: LiveSession) => s.exercises.map((e) => e.supersetGroup);
const idsOf = (s: LiveSession) => s.exercises.map((e) => e.sets.map((one) => one.id));
const setOf = (s: LiveSession, id: string) =>
  s.exercises.flatMap((e) => e.sets).find((one) => one.id === id);

describe("ticks", () => {
  test("a tick keeps its time and starts the rest of that set", () => {
    const s = tick(simple(), "r1", at(30));
    expect(setOf(s, "r1")?.completedAt).toBe(at(30));
    expect(s.rest).toEqual({ setId: "r1", seconds: 90, endsAt: at(120) });
    expect(setOf(s, "r2")?.completedAt).toBeNull();
  });

  test("an untick opens the set and stops the rest that it started", () => {
    const s = untick(tick(simple(), "b1", at(30)), "b1");
    expect(s).toEqual(simple());
  });

  test("an untick of another set leaves the rest", () => {
    const both = tick(tick(simple(), "b1", at(0)), "b2", at(200));
    const s = untick(both, "b1");
    expect(setOf(s, "b1")?.completedAt).toBeNull();
    expect(s.rest).toEqual({ setId: "b2", seconds: 120, endsAt: at(320) });
  });

  test.each([null, 0])("a set with a rest of %s starts none", (restSeconds) => {
    const s = tick(session(exercise("bench", [set("b1", { restSeconds })])), "b1", at(5));
    expect(setOf(s, "b1")?.completedAt).toBe(at(5));
    expect(s.rest).toBeNull();
  });

  test("a second tick keeps the first time and the rest", () => {
    const once = tick(simple(), "b1", at(0));
    expect(tick(once, "b1", at(50))).toBe(once);
  });

  test("a superset rests after its last exercise only", () => {
    const first = tick(paired(), "b1", at(0));
    expect(setOf(first, "b1")?.completedAt).toBe(at(0));
    expect(first.rest).toBeNull();
    expect(tick(first, "r1", at(40)).rest).toEqual({ setId: "r1", seconds: 120, endsAt: at(160) });
  });

  test("after a reorder the new last exercise of the superset starts the rest", () => {
    const s = reorder(paired(), ["row", "bench", "curl"]);
    expect(tick(s, "r1", at(0)).rest).toBeNull();
    expect(tick(s, "b1", at(0)).rest?.setId).toBe("b1");
  });
});

describe("a superset goes round by round", () => {
  test("the next set is the partner's after a tick, and the next round after it", () => {
    const first = tick(paired(), "b1", at(0));
    expect(nextSetId(first)).toBe("r1");
    expect(nextSetId(tick(first, "r1", at(30)))).toBe("b2");
    expect(nextSetId(simple())).toBe("b1");
  });

  test("warm-ups of one partner don't shift the rounds", () => {
    const s = session(
      exercise("bench", [set("bw", { warmup: true }), set("b1"), set("b2")], 1),
      exercise("row", [set("r1"), set("r2")], 1),
    );
    expect(nextSetId(s)).toBe("bw");
    const warm = tick(s, "bw", at(0));
    expect(nextSetId(warm)).toBe("b1");
    expect(nextSetId(tick(warm, "b1", at(5)))).toBe("r1");
  });

  test("the rest also comes when the partner has no set left in the round", () => {
    const s = session(
      exercise("bench", [set("b1"), set("b2")], 1),
      exercise("row", [set("r1")], 1),
      exercise("curl", [set("c1")]),
    );
    const round = tick(tick(s, "b1", at(0)), "r1", at(30));
    expect(tick(round, "b2", at(200)).rest?.setId).toBe("b2");
  });

  test("the first partner starts the rest when it closes the round", () => {
    expect(tick(tick(paired(), "r1", at(0)), "b1", at(30)).rest?.setId).toBe("b1");
  });
});

describe("the last open set", () => {
  const two = () => session(exercise("bench", [set("b1")]), exercise("row", [set("r1")]));

  test("starts no rest, and the one that runs ends", () => {
    const first = tick(two(), "r1", at(0));
    expect(first.rest?.setId).toBe("r1");
    expect(tick(first, "b1", at(10)).rest).toBeNull();
  });

  test("starts none when it is unticked and ticked again", () => {
    const done = tick(tick(two(), "r1", at(0)), "b1", at(10));
    const again = tick(untick(done, "b1"), "b1", at(20));
    expect(setOf(again, "b1")?.completedAt).toBe(at(20));
    expect(again.rest).toBeNull();
  });

  test("a set added afterwards starts no rest by itself", () => {
    const done = tick(tick(two(), "r1", at(0)), "b1", at(10));
    expect(addSet(done, "bench", "b2").rest).toBeNull();
  });
});

describe("sets", () => {
  test("a new set copies kg and reps of the last one and is open", () => {
    const start = session(
      exercise("bench", [
        set("b1"),
        set("b2", { kg: 42.5, reps: 8, rpe: 9, startedAt: at(0), completedAt: at(30) }),
      ]),
    );
    const s = addSet(start, "bench", "b3");
    expect(idsOf(s)).toEqual([["b1", "b2", "b3"]]);
    expect(setOf(s, "b3")).toEqual(set("b3", { kg: 42.5, reps: 8 }));
  });

  test("an exercise without sets gets one like the last set of last time", () => {
    const bench = {
      ...exercise("bench", []),
      last: [{ kg: 35, reps: 12, seconds: null, warmup: false }],
    };
    expect(setOf(addSet(session(bench), "bench", "b1"), "b1")).toEqual(
      set("b1", { kg: 35, reps: 12, restSeconds: null }),
    );
    expect(setOf(addSet(session(exercise("bench", [])), "bench", "b1"), "b1")).toEqual(
      set("b1", { kg: 0, reps: null, restSeconds: null }),
    );
  });

  test("a change is only for this set", () => {
    const s = changeSet(simple(), "b1", { kg: 45, reps: 6 });
    expect(setOf(s, "b1")).toEqual(set("b1", { kg: 45, reps: 6 }));
    expect(setOf(s, "b2")).toEqual(set("b2"));
    expect(s.exercises.slice(1)).toEqual(simple().exercises.slice(1));
  });

  test("a change of a finished set keeps its tick and the rest", () => {
    const ticked = tick(simple(), "b1", at(0));
    const s = changeSet(ticked, "b1", { reps: 6 });
    expect(setOf(s, "b1")?.completedAt).toBe(at(0));
    expect(s.rest).toEqual(ticked.rest);
  });

  test("a removed set stops the rest that it started, and no other", () => {
    const ticked = tick(simple(), "b1", at(0));
    expect(removeSet(ticked, "b1").rest).toBeNull();
    expect(idsOf(removeSet(ticked, "b1"))).toEqual([["b2"], ["r1", "r2"], ["c1"]]);
    expect(removeSet(ticked, "b2").rest).toEqual(ticked.rest);
  });
});

describe("exercises", () => {
  test("a new exercise comes at the end, or at its place", () => {
    const dip = exercise("dip", [set("d1")]);
    expect(keysOf(addExercise(simple(), dip))).toEqual(["bench", "row", "curl", "dip"]);
    expect(keysOf(addExercise(simple(), dip, 1))).toEqual(["bench", "dip", "row", "curl"]);
    expect(keysOf(addExercise(simple(), dip, 0))).toEqual(["dip", "bench", "row", "curl"]);
  });

  test("an exercise that is already there is not added again", () => {
    const s = simple();
    expect(addExercise(s, exercise("bench", [set("new")]))).toBe(s);
    expect(addExercise(s, exercise("dip", [set("b1")]))).toBe(s);
  });

  test("a removed exercise keeps the ticks of the others and stops its own rest", () => {
    const ticked = tick(tick(simple(), "b1", at(0)), "r1", at(200));
    const withoutBench = removeExercise(ticked, "bench");
    expect(keysOf(withoutBench)).toEqual(["row", "curl"]);
    expect(setOf(withoutBench, "r1")?.completedAt).toBe(at(200));
    expect(withoutBench.rest).toEqual(ticked.rest);
    const withoutRow = removeExercise(ticked, "row");
    expect(setOf(withoutRow, "b1")?.completedAt).toBe(at(0));
    expect(withoutRow.rest).toBeNull();
  });

  test("the partner of a removed exercise stands alone and rests again", () => {
    const s = removeExercise(paired(), "row");
    expect(groupsOf(s)).toEqual([null, null]);
    expect(tick(s, "b1", at(0)).rest?.setId).toBe("b1");
  });

  test("a new order keeps the sets of each exercise", () => {
    const s = reorder(tick(simple(), "b1", at(0)), ["curl", "bench", "row"]);
    expect(keysOf(s)).toEqual(["curl", "bench", "row"]);
    expect(idsOf(s)).toEqual([["c1"], ["b1", "b2"], ["r1", "r2"]]);
    expect(setOf(s, "b1")?.completedAt).toBe(at(0));
    expect(s.rest?.setId).toBe("b1");
  });

  test("an exercise that the new order doesn't name comes after the others", () => {
    expect(keysOf(reorder(simple(), ["curl"]))).toEqual(["curl", "bench", "row"]);
    expect(keysOf(reorder(simple(), ["curl", "curl"]))).toEqual(["bench", "row", "curl"]);
  });

  test("the same exercise twice in a routine loses no set", () => {
    const twice = session(
      exercise("bench", [set("b1")]),
      exercise("row", [set("r1")]),
      exercise("bench", [set("b2")]),
    );
    expect(idsOf(reorder(twice, ["bench", "bench", "row"]))).toEqual([["b1"], ["b2"], ["r1"]]);
    expect(idsOf(removeExercise(twice, "bench"))).toEqual([["r1"], ["b2"]]);
  });

  test("the entry id names the second of two, and the first keeps its ticks", () => {
    const start = session(
      { ...exercise("bench", [set("b1")]), entryId: "one" },
      { ...exercise("bench", [set("b2")]), entryId: "two" },
      exercise("row", [set("r1")]),
    );
    const s = tick(start, "b1", at(0));
    expect(idsOf(addSet(s, "two", "b3"))).toEqual([["b1"], ["b2", "b3"], ["r1"]]);
    expect(idsOf(reorder(s, ["two"]))).toEqual([["b2"], ["b1"], ["r1"]]);
    expect(groupsOf(superset(s, ["two", "row"], true))).toEqual([null, 1, 1]);
    const without = removeExercise(s, "two");
    expect(idsOf(without)).toEqual([["b1"], ["r1"]]);
    expect(setOf(without, "b1")?.completedAt).toBe(at(0));
    expect(without.rest).toEqual(s.rest);
  });

  test("a superset gets a number of its own, and ends again", () => {
    const start = session(
      exercise("bench", [set("b1")], 1),
      exercise("row", [set("r1")], 1),
      exercise("curl", [set("c1")]),
      exercise("dip", [set("d1")]),
    );
    const both = superset(start, ["curl", "dip"], true);
    expect(groupsOf(both)).toEqual([1, 1, 2, 2]);
    expect(groupsOf(superset(both, ["bench", "row"], false))).toEqual([null, null, 2, 2]);
    expect(groupsOf(superset(both, ["bench"], false))).toEqual([null, null, 2, 2]);
  });

  test("an exercise in a new superset leaves its old partner alone", () => {
    expect(groupsOf(superset(paired(), ["row", "curl"], true))).toEqual([null, 2, 2]);
  });

  test("one exercise is no superset", () => {
    const s = simple();
    expect(superset(s, ["bench"], true)).toBe(s);
  });
});

describe("rest", () => {
  const resting = () => startRest(simple(), "b1", 120, at(0));

  test("a rest of 120 seconds has 70 left after 50", () => {
    expect(resting().rest).toEqual({ setId: "b1", seconds: 120, endsAt: at(120) });
    expect(restLeft(resting(), at(50))).toBe(70);
  });

  test("30 seconds more make 100 of them, and 30 less make 40", () => {
    const more = changeRest(resting(), 30, at(50));
    expect(more.rest).toEqual({ setId: "b1", seconds: 150, endsAt: at(150) });
    expect(restLeft(more, at(50))).toBe(100);
    expect(restLeft(changeRest(resting(), -30, at(50)), at(50))).toBe(40);
  });

  test("taking away more than is left ends the rest", () => {
    expect(changeRest(resting(), -70, at(50)).rest).toBeNull();
    expect(changeRest(resting(), -300, at(50)).rest).toBeNull();
  });

  test("time that is added to a rest that is over counts from now", () => {
    expect(restLeft(changeRest(resting(), 30, at(500)), at(500))).toBe(30);
  });

  test("a rest that ended a minute ago has 0 left, and so has no rest", () => {
    expect(restLeft(resting(), at(180))).toBe(0);
    expect(restLeft(simple(), at(0))).toBe(0);
  });

  test("a part of a second counts as one, so 0 means that it is over", () => {
    expect(restLeft(resting(), at(119.4))).toBe(1);
    expect(restLeft(resting(), at(120))).toBe(0);
  });

  test("a new rest takes the place of the old one", () => {
    expect(startRest(resting(), "r1", 60, at(10)).rest).toEqual({
      setId: "r1",
      seconds: 60,
      endsAt: at(70),
    });
  });

  test("a stopped rest is gone", () => {
    expect(stopRest(resting())).toEqual(simple());
  });
});

test("an unknown id or key gives the same session back", () => {
  const s = tick(simple(), "b1", at(0));
  const same: LiveSession[] = [
    tick(s, "none", at(1)),
    untick(s, "none"),
    untick(s, "b2"),
    changeSet(s, "none", { kg: 1 }),
    addSet(s, "none", "new"),
    addSet(s, "bench", "r1"),
    removeSet(s, "none"),
    removeExercise(s, "none"),
    reorder(s, ["curl", "none"]),
    superset(s, ["bench", "none"], true),
    superset(s, ["none"], false),
    startRest(s, "none", 60, at(1)),
    startRest(s, "b2", 0, at(1)),
    changeRest(simple(), 30, at(1)),
  ];
  same.slice(0, -1).forEach((one) => expect(one).toBe(s));
  expect(same.at(-1)).toEqual(simple());
});

/** Mulberry32: the same numbers from 0 to 1 in every run. */
function randomFrom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("5,000 random orders lose no set, double none and keep every tick", () => {
  const random = randomFrom(20261227);
  const below = (n: number) => Math.floor(random() * n);
  const pick = <T>(list: T[]): T | undefined => list[below(list.length)];
  const kinds = new Set<string>();

  for (let order = 0; order < 5000; order++) {
    let s = paired();
    let now = 0;
    let made = 0;
    /** What we expect: the sets of each exercise, and the time of each tick. */
    let sets = new Map(s.exercises.map((e) => [e.key, e.sets.map((one) => one.id)]));
    const ticks = new Map<string, string>();

    for (let step = 0; step < 12; step++) {
      now += below(100);
      const key = pick([...sets.keys()]) ?? "none";
      const id = pick([...sets.values()].flat()) ?? "none";
      const owner = [...sets].find(([, ids]) => ids.includes(id))?.[0] ?? "none";
      const fresh = `new-${++made}`;
      const steps: Record<string, () => LiveSession> = {
        tick: () => {
          if (id !== "none" && !ticks.has(id)) ticks.set(id, at(now));
          return tick(s, id, at(now));
        },
        untick: () => {
          ticks.delete(id);
          return untick(s, id);
        },
        changeSet: () => changeSet(s, id, { kg: below(100) }),
        addSet: () => {
          sets.get(key)?.push(fresh);
          return addSet(s, key, fresh);
        },
        removeSet: () => {
          ticks.delete(id);
          sets.set(owner, sets.get(owner)?.filter((one) => one !== id) ?? []);
          if (owner === "none") sets.delete("none");
          return removeSet(s, id);
        },
        addExercise: () => {
          sets.set(fresh, [`${fresh}-1`]);
          return addExercise(s, exercise(fresh, [set(`${fresh}-1`)]), below(6));
        },
        removeExercise: () => {
          sets.get(key)?.forEach((one) => ticks.delete(one));
          sets.delete(key);
          return removeExercise(s, key);
        },
        reorder: () => {
          const some = [...sets.keys()].filter(() => random() < 0.7);
          return reorder(s, random() < 0.5 ? some.reverse() : some);
        },
        superset: () => superset(s, [...new Set([key, owner])], random() < 0.6),
        startRest: () => startRest(s, id, below(200), at(now)),
        changeRest: () => changeRest(s, below(200) - 100, at(now)),
        stopRest: () => stopRest(s),
      };
      const kind = pick(Object.keys(steps))!;
      kinds.add(kind);

      // The session is frozen, and a write to it throws. The text finds the rest.
      const before = JSON.stringify(s);
      const old = s;
      s = frozen(steps[kind]!());
      expect(JSON.stringify(old)).toBe(before);

      // As texts, because 60,000 comparisons of objects take long.
      const text = (pairs: Iterable<unknown>) => JSON.stringify([...pairs].map(String).sort());
      expect(s.exercises).toHaveLength(sets.size);
      expect(text(s.exercises.map((e) => [e.key, e.sets.map((one) => one.id)]))).toBe(text(sets));
      const done = s.exercises.flatMap((e) => e.sets).filter((one) => one.completedAt !== null);
      expect(text(done.map((one) => [one.id, one.completedAt]))).toBe(text(ticks));
      if (s.rest) expect(setOf(s, s.rest.setId)).toBeDefined();
    }
  }
  expect(kinds.size).toBe(12);
});
