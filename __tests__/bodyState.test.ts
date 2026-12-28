import { MUSCLES } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { momentOf, musclesOf, NO_BODY, partOf } from "../src/core/body";
import type { Body, Injury, InjuryArea, Mark, Moment, Side } from "../src/core/body";
import { areasOf, lastOver, sidesOf, stateOf } from "../src/core/bodyState";
import type { BodyState } from "../src/core/bodyState";

const TODAY = "2026-12-27";

/** `on(20, 9)` is 20 December at nine. */
const on = (date: number, hour = 12): Moment => {
  const day = `2026-12-${String(date).padStart(2, "0")}`;
  return { day, at: `${day}T${String(hour).padStart(2, "0")}:00:00.000Z` };
};
const mark = (
  kind: Mark["kind"],
  muscle: Muscle,
  from: Moment,
  to: Moment | null = null,
): Mark => ({
  id: `${kind}-${muscle}-${from.at}`,
  muscle,
  kind,
  from,
  to,
});
const injury = (
  area: InjuryArea,
  side: Side | null = null,
  from = on(1),
  to: Moment | null = null,
): Injury => ({ id: `${area}-${side}-${from.at}`, area, side, cleared: null, from, to });
const workout = (start: Moment, end: Moment): Body["workouts"][number] => ({
  startedAt: start.at,
  finishedAt: end.at,
  day: start.day,
  sport: "lift",
  good: true,
  throws: null,
});
const body = (parts: Partial<Body>): Body => ({ ...NO_BODY, ...parts });

const shoulder = body({ injuries: [injury("shoulder")] });
const chestHealed = body({
  over: [mark("hurt", "chest", on(20), on(26))],
  workouts: [workout(on(22, 17), on(22, 18))],
});
const sameDay = [mark("hurt", "chest", on(27, 9), on(27, 15))];

describe("stateOf", () => {
  it.each<[string, Body, Muscle, BodyState]>([
    ["a shoulder injury", shoulder, "front-delts", "injury"],
    ["a shoulder injury", shoulder, "side-delts", "injury"],
    ["a shoulder injury", shoulder, "rear-delts", "injury"],
    ["a shoulder injury", shoulder, "rotator-cuff", "injury"],
    ["a shoulder injury", shoulder, "chest", null],
    ["nothing", NO_BODY, "chest", null],
    ["sore today", body({ marks: [mark("sore", "front-delts", on(27))] }), "front-delts", "sore"],
    [
      "sore on day 1",
      body({ marks: [mark("sore", "front-delts", on(26))] }),
      "front-delts",
      "sore",
    ],
    ["sore on day 2", body({ marks: [mark("sore", "front-delts", on(25))] }), "front-delts", null],
    [
      "hurt for weeks",
      body({ marks: [mark("hurt", "front-delts", on(1))] }),
      "front-delts",
      "hurt",
    ],
    [
      "sore and tired",
      body({
        marks: [mark("sore", "chest", on(27))],
        tired: { chest: { daysLeft: 1, from: "Push" } },
      }),
      "chest",
      "sore",
    ],
    ["tired", body({ tired: { chest: { daysLeft: 1, from: "Push" } } }), "chest", "tired"],
    ["healed, not trained since", chestHealed, "chest", "back"],
    [
      "healed, and sore since before that",
      { ...chestHealed, marks: [mark("sore", "chest", on(25))] },
      "chest",
      "back",
    ],
    [
      "healed, and sore after that",
      { ...chestHealed, marks: [mark("sore", "chest", on(27))] },
      "chest",
      "sore",
    ],
    [
      "healed and trained since",
      { ...chestHealed, trainedMuscles: { chest: on(27).at } },
      "chest",
      null,
    ],
    [
      "healed and hurt again",
      { ...chestHealed, marks: [mark("hurt", "chest", on(27))] },
      "chest",
      "hurt",
    ],
    ["marked by mistake", body({ over: sameDay }), "chest", null],
    [
      "an injury added by mistake",
      body({ over: [injury("shoulder", "right", on(27, 9), on(27, 15))] }),
      "front-delts",
      null,
    ],
    [
      "hurt and gone on one day, with a workout in between",
      body({ over: sameDay, workouts: [workout(on(27, 10), on(27, 11))] }),
      "chest",
      "back",
    ],
    [
      "hurting quads and a knee injury",
      body({ marks: [mark("hurt", "quads", on(20))], injuries: [injury("knee")] }),
      "quads",
      "injury",
    ],
  ])("%s", (_, state, muscle, expected) => {
    expect(stateOf(muscle, state, TODAY)).toBe(expected);
  });

  it("is back in every muscle of a healed injury", () => {
    const healed = body({ over: [injury("shoulder", "left", on(1), on(26))] });
    const back = MUSCLES.filter((muscle) => stateOf(muscle, healed, TODAY) === "back");
    expect(back).toEqual(["front-delts", "side-delts", "rear-delts", "rotator-cuff"]);
  });

  it("stays back when it was healed during the workout that trained it", () => {
    const state = { ...chestHealed, trainedMuscles: { chest: on(26, 11).at } };
    expect(stateOf("chest", state, TODAY)).toBe("back");
  });

  it("stays back after a mark by mistake", () => {
    const state = { ...chestHealed, over: [...chestHealed.over, ...sameDay] };
    expect(stateOf("chest", state, TODAY)).toBe("back");
  });

  it("is back again when a soreness that came later faded or was taken off", () => {
    const open = { ...chestHealed, marks: [mark("sore", "chest", on(27))] };
    const days = [TODAY, "2026-12-28", "2026-12-29"].map((day) => stateOf("chest", open, day));
    expect(days).toEqual(["sore", "sore", "back"]);
    const off = mark("sore", "chest", on(26, 20), on(27, 9));
    const state = { ...chestHealed, over: [...chestHealed.over, off] };
    expect(stateOf("chest", state, TODAY)).toBe("back");
    const trained = { ...state, trainedMuscles: { chest: on(27, 10).at } };
    expect(stateOf("chest", trained, TODAY)).toBeNull();
  });

  it("is sore when a pain was changed to a soreness, and back after that", () => {
    const state = { ...chestHealed, marks: [mark("sore", "chest", on(26))] };
    expect(stateOf("chest", state, TODAY)).toBe("sore");
    expect(stateOf("chest", state, "2026-12-28")).toBe("back");
  });

  it.each([
    ["the end of a year", "2026-12-31", "2027-01-01", "2027-01-02"],
    ["29 February", "2028-02-28", "2028-02-29", "2028-03-01"],
    ["the end of February", "2027-02-28", "2027-03-01", "2027-03-02"],
    ["the start of summer time", "2027-03-27", "2027-03-28", "2027-03-29"],
    ["the end of summer time", "2027-10-30", "2027-10-31", "2027-11-01"],
  ])("counts two days of soreness over %s", (_, first, second, third) => {
    const state = body({
      marks: [mark("sore", "chest", { day: first, at: `${first}T22:59:00.000Z` })],
    });
    const states = [first, second, third].map((today) => stateOf("chest", state, today));
    expect(states).toEqual(["sore", "sore", null]);
  });
});

describe("lastOver", () => {
  const long = mark("hurt", "chest", on(1), on(20));
  const short = mark("hurt", "chest", on(5), on(10));
  const any = () => true;

  it("takes the one that was closed last, whichever began first", () => {
    expect(lastOver(body({ over: [long, short] }), null, any)).toBe(long);
    expect(lastOver(body({ over: [short, long] }), null, any)).toBe(long);
    const later = mark("hurt", "chest", on(5), on(22));
    expect(lastOver(body({ over: [later, long] }), null, any)).toBe(later);
  });

  it("leaves out what was over before the training", () => {
    const state = body({ over: [long, short] });
    expect(lastOver(state, on(21).at, any)).toBeNull();
    expect(lastOver(state, on(15).at, any)).toBe(long);
    expect(lastOver(state, long.to!.at, any)).toBe(long);
  });

  it("asks which entries count", () => {
    const state = body({ over: [long, short] });
    expect(lastOver(state, null, (entry) => entry.id === short.id)).toBe(short);
    expect(lastOver(state, null, () => false)).toBeNull();
  });

  it("knows injuries, and no soreness", () => {
    const knee = injury("knee", "left", on(1), on(12));
    const state = body({ over: [knee, mark("sore", "quads", on(20), on(22))] });
    expect(lastOver(state, null, any)).toBe(knee);
  });

  it("only takes a workout that was finished between the start and the end", () => {
    const before = workout(on(27, 7), on(27, 8));
    const during = workout(on(27, 8), on(27, 10));
    const unfinished = workout(on(27, 14), on(27, 16));
    const answer = (workouts: Body["workouts"]) =>
      lastOver(body({ over: sameDay, workouts }), null, any);
    expect(answer([before, unfinished])).toBeNull();
    expect(answer([during])).toBe(sameDay[0]);
    // A pain said at Finish has the moment of the finish
    expect(answer([workout(on(27, 8), on(27, 9))])).toBe(sameDay[0]);
  });

  it("compares moments, however the time is written", () => {
    // 12:30 in UTC, and so after the end of `long` at 12:00
    const state = body({ over: [long] });
    expect(lastOver(state, "2026-12-20T07:30:00-05:00", any)).toBeNull();
    expect(lastOver(state, "2026-12-20T13:30:00+02:00", any)).toBe(long);
  });
});

describe("areasOf and sidesOf", () => {
  const left = injury("shoulder", "left");
  const right = injury("shoulder", "right");

  it("gives the injuries and what hurts", () => {
    const state = body({ injuries: [left], marks: [mark("hurt", "quads", on(20))] });
    expect(areasOf(state)).toEqual(["shoulder", "knee"]);
  });

  it("gives an area once, with both sides", () => {
    const state = body({ injuries: [right, left], marks: [mark("hurt", "side-delts", on(20))] });
    expect(areasOf(state)).toEqual(["shoulder"]);
    expect(sidesOf(state, "shoulder")).toEqual(["left", "right"]);
    expect(sidesOf(state, "knee")).toEqual([]);
  });

  it("keeps the other side when one is healed", () => {
    const state = body({ injuries: [right], over: [{ ...left, to: on(26) }] });
    expect(stateOf("front-delts", state, TODAY)).toBe("injury");
    expect(sidesOf(state, "shoulder")).toEqual(["right"]);
  });

  it("has no side for an injury without one", () => {
    expect(sidesOf(shoulder, "shoulder")).toEqual([]);
  });

  it("gives nothing for sore muscles", () => {
    const marks = MUSCLES.map((muscle) => mark("sore", muscle, on(27)));
    expect(areasOf(body({ marks }))).toEqual([]);
  });

  const AREA_OF: Record<Muscle, InjuryArea> = {
    "front-delts": "shoulder",
    "side-delts": "shoulder",
    "rear-delts": "shoulder",
    "rotator-cuff": "shoulder",
    biceps: "arm",
    triceps: "arm",
    forearms: "arm",
    "upper-back": "back",
    traps: "back",
    "lower-back": "back",
    lats: "lats",
    chest: "chest",
    serratus: "chest",
    abs: "abs",
    obliques: "abs",
    glutes: "hip",
    adductors: "hip",
    abductors: "hip",
    "hip-flexors": "hip",
    quads: "knee",
    hamstrings: "knee",
    calves: "ankle",
    shins: "ankle",
    neck: "head",
  };
  it.each(MUSCLES)("knows the area of hurting %s", (muscle) => {
    expect(areasOf(body({ marks: [mark("hurt", muscle, on(20))] }))).toEqual([AREA_OF[muscle]]);
  });
});

it.each<[InjuryArea, Muscle[]]>([
  ["shoulder", ["front-delts", "side-delts", "rear-delts", "rotator-cuff"]],
  ["arm", ["biceps", "triceps", "forearms"]],
  ["back", ["lower-back", "upper-back"]],
  ["hip", ["glutes", "adductors"]],
  ["knee", ["quads", "hamstrings"]],
  ["ankle", ["calves"]],
  ["chest", ["chest"]],
  ["abs", ["abs"]],
  ["lats", ["lats"]],
  ["head", []],
  ["other", []],
])("musclesOf %s", (area, muscles) => {
  expect(musclesOf(area)).toEqual(muscles);
});

it.each<[string, Muscle[]]>([
  ["shoulders", ["front-delts", "side-delts", "rear-delts", "rotator-cuff"]],
  ["chest", ["chest", "serratus"]],
  ["back", ["lats", "upper-back", "lower-back", "traps"]],
  ["arms", ["biceps", "triceps", "forearms"]],
  ["legs", ["quads", "hamstrings", "glutes", "calves", "adductors", "abductors"]],
  ["abs", ["abs", "obliques"]],
  ["neck", ["neck"]],
  ["shins", ["shins"]],
  ["hip flexors", ["hip-flexors"]],
])("partOf gives %s", (part, muscles) => {
  expect(muscles.map(partOf)).toEqual(muscles.map(() => part));
});

describe("momentOf", () => {
  it.each([
    ["just after midnight", new Date(2026, 11, 27, 0, 5), "2026-12-27"],
    ["just before midnight", new Date(2026, 11, 27, 23, 55), "2026-12-27"],
    ["the last evening of a year", new Date(2026, 11, 31, 23, 59), "2026-12-31"],
    ["the first of January", new Date(2027, 0, 1, 0, 0), "2027-01-01"],
    ["29 February", new Date(2028, 1, 29, 23, 30), "2028-02-29"],
    ["the start of summer time", new Date(2027, 2, 28, 3, 30), "2027-03-28"],
    ["the end of summer time", new Date(2027, 9, 31, 2, 30), "2027-10-31"],
  ])("has the day of the phone at %s", (_, date, day) => {
    expect(momentOf(date)).toEqual({ day, at: date.toISOString() });
  });
});

describe("random lists", () => {
  /** The same numbers from 0 to 1 on every run (mulberry32). */
  function seeded(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  it("doesn't depend on the order, and is never back without a closed entry", () => {
    const random = seeded(20261227);
    const below = (count: number) => Math.floor(random() * count);
    const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
    const shuffled = <T>(list: T[]): T[] =>
      list
        .map((item) => ({ item, place: random() }))
        .sort((a, b) => a.place - b.place)
        .map(({ item }) => item);
    // Few muscles, days and hours, so that entries often meet
    const muscles = ["chest", "front-delts", "quads"] as const;
    const moment = () => on(22 + below(6), 8 + below(4));
    /** Two moments, the earlier one first. */
    const span = (): [Moment, Moment] => {
      const [a, b] = [moment(), moment()];
      return a.at < b.at ? [a, b] : [b, a];
    };
    const seen = new Map<BodyState, number>();

    for (let round = 0; round < 3000; round++) {
      const entry = (closed: boolean): Mark | Injury => {
        const [from, to] = span();
        const end = closed ? to : null;
        return random() < 0.25
          ? injury(pick(["shoulder", "knee", "chest"]), pick(["left", "right", null]), from, end)
          : mark(pick(["sore", "sore", "hurt"]), pick(muscles), from, end);
      };
      const entries = (count: number, closed: boolean) =>
        Array.from({ length: below(count) }, () => entry(closed));
      const open = entries(4, false);
      const state = body({
        marks: open.filter((each): each is Mark => "muscle" in each),
        injuries: open.filter((each): each is Injury => "area" in each),
        over: entries(6, true),
        workouts: Array.from({ length: below(5) }, () => workout(...span())),
        trainedMuscles: random() < 0.3 ? { [pick(muscles)]: moment().at } : {},
        tired: random() < 0.6 ? { [pick(muscles)]: { daysLeft: 1, from: "Push" } } : {},
      });
      const mixed: Body = {
        ...state,
        marks: shuffled(state.marks),
        injuries: shuffled(state.injuries),
        over: shuffled(state.over),
        workouts: shuffled(state.workouts),
      };
      for (const muscle of muscles) {
        const answer = stateOf(muscle, state, TODAY);
        seen.set(answer, (seen.get(answer) ?? 0) + 1);
        expect(stateOf(muscle, mixed, TODAY)).toBe(answer);
        if (answer !== "back") continue;
        const closed = state.over.filter((each) =>
          "muscle" in each
            ? each.kind === "hurt" && each.muscle === muscle
            : musclesOf(each.area).includes(muscle),
        );
        expect(closed).not.toEqual([]);
      }
      const last = lastOver(state, null, () => true);
      expect(lastOver(mixed, null, () => true)).toEqual(last);
    }
    // Every state came up often enough to say something
    for (const each of ["injury", "hurt", "back", "sore", "tired", null] as const)
      expect([each, (seen.get(each) ?? 0) > 100]).toEqual([each, true]);
  });
});
