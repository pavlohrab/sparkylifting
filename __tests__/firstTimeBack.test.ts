import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { NO_BODY } from "../src/core/body";
import type { Body, Injury, InjuryArea, Mark, Moment, Side } from "../src/core/body";
import { dayPlan, firstTimeBack, leftOut, lightWhy, stateToday } from "../src/core/dayPlan";
import { routineExercise } from "../src/core/routineTypes";
import type { ExerciseMuscles, RoutineExercise } from "../src/core/routineTypes";
import type { DayItem, TargetSet } from "../src/core/targetTypes";

const TODAY = "2026-12-27";

/** `on(20, 9)` is 20 December at nine. */
const on = (date: number, hour = 12): Moment => {
  const day = `2026-12-${String(date).padStart(2, "0")}`;
  return { day, at: `${day}T${String(hour).padStart(2, "0")}:00:00.000Z` };
};
const hurt = (muscle: Muscle, from = on(20), to: Moment | null = on(26)): Mark => ({
  id: `hurt-${muscle}-${from.at}`,
  muscle,
  kind: "hurt",
  from,
  to,
});
const injury = (
  area: InjuryArea,
  side: Side | null = null,
  from = on(20),
  to: Moment | null = on(26),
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
const over = (...entries: Body["over"]): Body =>
  body({ over: entries, workouts: [workout(on(22, 17), on(22, 18))] });

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const own = (muscles: ExerciseMuscles | null): RoutineExercise =>
  routineExercise({ id: "own-1", name: "My press", muscles, equipment: [], metric: "weight" });

const bench = lift("barbell-bench-press");
const overhead = lift("barbell-overhead-press");
const squat = lift("barbell-back-squat");
const plank = lift("plank");

/** One exercise with a target of 3 × 10. */
function itemOf(e: RoutineExercise, given: Body, kg: number, today = TODAY): DayItem {
  const target = Array.from({ length: 3 }, (): TargetSet => ({ kg, reps: 10, seconds: null }));
  const { items } = dayPlan(
    { id: "r1", name: "Upper", folder: null, sport: "lift", exercises: [e] },
    given,
    today,
    { [e.catalogId ?? e.ownId ?? ""]: target },
    [],
  );
  return items[0]!;
}

const FRONT = over(hurt("front-delts"));
const LEFT = over(injury("shoulder", "left"));
const BACK = over(hurt("lower-back"), hurt("upper-back"));
const BENCH_DONE = body({
  ...FRONT,
  trained: { "barbell-bench-press": on(27, 9).at },
  workouts: [...FRONT.workouts, workout(on(27, 9), on(27, 10))],
});

type Row = [
  name: string,
  given: Body,
  exercise: RoutineExercise,
  kg: number,
  expected: { kind: DayItem["kind"]; kg: number | null; why?: string },
];
const ROWS: Row[] = [
  [
    "lower back, hack squat",
    over(hurt("lower-back")),
    lift("barbell-hack-squat"),
    62.5,
    { kind: "light", kg: 55, why: "Your back has just healed, so do 55 kg today." },
  ],
  [
    "lower back, farmer's walk by time",
    over(hurt("lower-back")),
    lift("dumbbell-farmers-walk", { timed: true, stepKg: 0 }),
    0,
    { kind: "light", kg: null },
  ],
  [
    "lower and upper back, Romanian deadlift",
    BACK,
    lift("barbell-romanian-deadlift"),
    62.5,
    { kind: "light", kg: 55, why: "Your back has just healed, so do 55 kg today." },
  ],
  [
    "lower and upper back, snatch",
    BACK,
    lift("kettlebell-single-arm-snatch", { stepKg: 4 }),
    16,
    { kind: "light", kg: 12 },
  ],
  ["chest, bench press", over(hurt("chest")), bench, 40, { kind: "light", kg: 35 }],
  [
    "front delts, bench press",
    FRONT,
    bench,
    40,
    { kind: "light", kg: 35, why: "Your shoulders have just healed, so do 35 kg today." },
  ],
  ["front delts, dip", FRONT, lift("triceps-dip"), 0, { kind: "light", kg: null }],
  [
    "front delts, bench press after it was trained",
    BENCH_DONE,
    bench,
    40,
    { kind: "planned", kg: null, why: "" },
  ],
  [
    "front delts, overhead press after a bench press",
    BENCH_DONE,
    overhead,
    40,
    { kind: "light", kg: 35 },
  ],
  [
    "left shoulder injury, bench press",
    LEFT,
    bench,
    40,
    { kind: "light", kg: 35, why: "Your left shoulder has just healed, so do 35 kg today." },
  ],
  [
    "abs, plank",
    over(hurt("abs")),
    plank,
    0,
    {
      kind: "light",
      kg: null,
      why: "Your abs have just healed. Hold it shorter, and stop if it hurts.",
    },
  ],
];

describe("the first time back in a day plan", () => {
  it.each(ROWS)("%s", (_name, given, exercise, kg, expected) => {
    const item = itemOf(exercise, given, kg);
    expect(item.kind).toBe(expected.kind);
    expect(item.sets?.map((set) => set.kg) ?? null).toEqual(
      expected.kg === null ? null : [expected.kg, expected.kg, expected.kg],
    );
    if (expected.why !== undefined) expect(item.why).toBe(expected.why);
    expect(item.ask).toBeNull();
    expect(stateToday(exercise, given, TODAY)).toBe(expected.kind === "light" ? "back" : null);
    expect(leftOut(exercise, given)).toBe(false);
  });

  it("gives the start of the sentence and the muscle", () => {
    expect(itemOf(bench, LEFT, 40)).toMatchObject({
      because: "Your left shoulder has just healed",
      muscle: "front-delts",
    });
  });

  it("says healed for a light shoulder exercise too, not to keep it light", () => {
    const rotation = lift("dumbbell-standing-external-rotation");
    expect(itemOf(rotation, LEFT, 6).because).toBe("Your left shoulder has just healed");
  });

  it("says healed only for three weeks, and stays lighter after that", () => {
    const [last, next] = ["2027-01-16", "2027-01-17"];
    expect(itemOf(bench, LEFT, 40, last).why).toBe(
      "Your left shoulder has just healed, so do 35 kg today.",
    );
    expect(itemOf(bench, LEFT, 40, next)).toMatchObject({
      kind: "light",
      why: "It is your first time since your left shoulder hurt, so do 35 kg today.",
    });
    expect(stateToday(bench, LEFT, "2027-12-27")).toBe("back");
  });

  it.each<[string, RoutineExercise, Body, number, string]>([
    [
      "several muscles",
      bench,
      FRONT,
      40,
      "It is your first time since your shoulders hurt, so do 35 kg today.",
    ],
    [
      "a hold",
      plank,
      over(hurt("abs")),
      0,
      "It is your first time since your abs hurt. Hold it shorter, and stop if it hurts.",
    ],
    [
      "no weight",
      lift("push-up"),
      LEFT,
      0,
      "It is your first time since your left shoulder hurt. Do fewer reps, and stop if it hurts.",
    ],
    [
      "no weight yet",
      bench,
      LEFT,
      0,
      "It is your first time since your left shoulder hurt. Start light, and stop if it hurts.",
    ],
    [
      "the empty bar",
      bench,
      LEFT,
      20,
      "It is your first time since your left shoulder hurt, so use an empty bar, or a lighter one.",
    ],
    [
      "help",
      lift("assisted-chin-up", { stepKg: 5 }),
      LEFT,
      30,
      "It is your first time since your left shoulder hurt, so take 35 kg of help today.",
    ],
  ])("has a sentence for a pain of long ago: %s", (_name, exercise, given, kg, why) => {
    expect(itemOf(exercise, given, kg, "2027-02-01").why).toBe(why);
  });

  it("lets what is still open decide", () => {
    const arm = body({ ...LEFT, marks: [hurt("triceps", on(27), null)] });
    expect(itemOf(bench, arm, 40).why).toBe(
      "This also works your arms, so do 35 kg today. Stop if it hurts.",
    );
    expect(stateToday(bench, arm, TODAY)).toBe("hurt");
    expect(firstTimeBack(bench, arm)).toBeNull();
    // It has nothing to do with an overhead press for the knee
    const knee = body({ ...LEFT, injuries: [injury("knee", "left", on(27), null)] });
    expect(stateToday(overhead, knee, TODAY)).toBe("back");
  });

  it("speaks of the bar on the back only while the shoulder is bad", () => {
    const open = body({ injuries: [injury("shoulder", "left", on(20), null)] });
    expect(itemOf(squat, open, 60).why).toContain("The bar turns your arm back.");
    expect(itemOf(squat, LEFT, 60)).toMatchObject({ kind: "planned", why: "" });
    expect(firstTimeBack(squat, LEFT)).toBeNull();
  });

  it("says both when the bar turns a bad arm and the back has healed", () => {
    const shoulder = injury("shoulder", "left", on(20), null);
    const both = body({ ...BACK, injuries: [shoulder] });
    const item = itemOf(squat, both, 60);
    expect(item).toMatchObject({
      kind: "light",
      why: "If the bar hurts your arm, take the leg press. Your back has just healed, so do 52.5 kg today.",
    });
    // The weight can go down once more after this
    expect(lightWhy(item.because!, squat, [{ kg: 45, reps: 10, seconds: null }])).toBe(
      "If the bar hurts your arm, take the leg press. Your back has just healed, so do 45 kg today.",
    );
    expect(itemOf(squat, both, 0).why).toBe(
      "If the bar hurts your arm, take the leg press. Your back has just healed, so start light.",
    );
    expect(itemOf(squat, both, 60, "2027-02-01").why).toBe(
      "If the bar hurts your arm, take the leg press. It is your first time since your back hurt, so do 52.5 kg today.",
    );
    // The bar is no matter for a deadlift
    expect(itemOf(lift("barbell-deadlift"), both, 60).why).toBe(
      "Your back has just healed, so do 52.5 kg today.",
    );
    const done = { ...both, trained: { "barbell-back-squat": on(27, 9).at } };
    expect(itemOf(squat, done, 60)).toMatchObject({
      kind: "planned",
      why: "The bar turns your arm back. If that hurts, take a goblet squat or the leg press.",
    });
  });

  it.each<[string, Body, RoutineExercise, string]>([
    [
      "a muscle, while its neighbor hurts",
      body({ ...over(hurt("quads")), marks: [hurt("calves", on(21), null)] }),
      squat,
      "Your quads have just healed",
    ],
    [
      "a muscle, while its neighbor is injured",
      body({ ...over(hurt("quads")), injuries: [injury("ankle", "left", on(21), null)] }),
      squat,
      "Your quads have just healed",
    ],
    [
      "an injured back, while the lats hurt",
      body({ ...over(injury("back")), marks: [hurt("lats", on(21), null)] }),
      squat,
      "Your lower back has just healed",
    ],
    [
      "the traps, which count as the back",
      body({ ...over(hurt("traps")), marks: [hurt("lats", on(21), null)] }),
      squat,
      "Your traps have just healed",
    ],
    [
      "a knee, while the calves hurt",
      body({ ...over(injury("knee", "left")), marks: [hurt("calves", on(21), null)] }),
      squat,
      "Your left knee has just healed",
    ],
    [
      "the whole part, while something else hurts",
      body({ ...over(hurt("quads")), marks: [hurt("biceps", on(21), null)] }),
      squat,
      "Your legs have just healed",
    ],
    [
      "nothing, while the muscle is still sore",
      body({ ...over(hurt("chest")), marks: [{ ...hurt("chest", on(26), null), kind: "sore" }] }),
      bench,
      "It is your first time since your chest hurt",
    ],
  ])("names what healed: %s", (_name, given, exercise, because) => {
    expect(itemOf(exercise, given, 60)).toMatchObject({ kind: "light", because });
  });

  it.each<[InjuryArea, RoutineExercise, number, number]>([
    ["shoulder", bench, 40, 35],
    ["knee", squat, 60, 52.5],
  ])("says both sides have healed when neither was trained since: %s", (area, e, kg, lighter) => {
    const both = over(injury(area, "left"), injury(area, "right", on(21), on(25)));
    expect(itemOf(e, both, kg).why).toBe(
      `Your ${area}s have just healed, so do ${lighter} kg today.`,
    );
    expect(itemOf(e, both, kg, "2027-02-01").why).toBe(
      `It is your first time since your ${area}s hurt, so do ${lighter} kg today.`,
    );
  });

  it.each<[InjuryArea, RoutineExercise]>([
    ["shoulder", bench],
    ["knee", squat],
  ])("names only the side that has just healed when the other did long ago: %s", (area, e) => {
    const right = injury(area, "right", on(1), on(5));
    const both = over(injury(area, "left"), right);
    // 21 days after the right one, and then 22
    expect(itemOf(e, both, 60, "2026-12-26").because).toBe(`Your ${area}s have just healed`);
    expect(itemOf(e, both, 60).because).toBe(`Your left ${area} has just healed`);
    // 21 days after the left one, and then 22
    expect(itemOf(e, both, 60, "2027-01-16").because).toBe(`Your left ${area} has just healed`);
    expect(itemOf(e, both, 60, "2027-01-17").because).toBe(
      `It is your first time since your ${area}s hurt`,
    );
  });

  it("names one side when the other was trained since it healed", () => {
    const both = over(
      injury("shoulder", "left", on(20), on(22)),
      injury("shoulder", "right", on(20), on(26)),
    );
    const trained = { ...both, trained: { "barbell-bench-press": on(23).at } };
    expect(itemOf(bench, trained, 40).because).toBe("Your right shoulder has just healed");
    // The overhead press wasn't trained, so both still wait for it
    expect(itemOf(overhead, trained, 40).because).toBe("Your shoulders have just healed");
  });

  it("names only the side that is still injured", () => {
    const open = injury("shoulder", "right", on(20), null);
    const one = body({ ...LEFT, injuries: [open] });
    expect(itemOf(bench, one, 40).why).toBe(
      "This also works your right shoulder, so do 35 kg today. Stop if it hurts.",
    );
  });

  it("knows an own exercise by its own id, and only with its muscles", () => {
    const press = own({ main: ["front-delts"], helping: [] });
    expect(firstTimeBack(press, LEFT)).toEqual(LEFT.over[0]);
    const done = body({ ...LEFT, trained: { "own-1": on(27, 9).at } });
    expect(firstTimeBack(press, done)).toBeNull();
    expect(itemOf(own(null), LEFT, 40)).toMatchObject({ kind: "planned", why: "" });
  });

  it("takes the last one that was closed", () => {
    const chest = hurt("chest", on(21), on(25));
    expect(firstTimeBack(bench, over(chest, injury("shoulder", "left")))?.id).toMatch("shoulder");
    // The chest has nothing to do with an overhead press
    const both = over(hurt("front-delts"), hurt("chest", on(21), on(27, 8)));
    expect(firstTimeBack(bench, both)?.id).toMatch("chest");
    expect(firstTimeBack(overhead, both)?.id).toMatch("front-delts");
  });

  it("doesn't count soreness, or a mistake of the same day", () => {
    expect(firstTimeBack(bench, over({ ...hurt("chest"), kind: "sore" }))).toBeNull();
    expect(firstTimeBack(bench, over(hurt("chest", on(26, 9), on(26, 10))))).toBeNull();
  });
});

describe("a chain of events", () => {
  it("ends only by training the exercise", () => {
    const pain = hurt("front-delts", on(20), on(22));
    const back = (given: Body) => [bench, overhead].map((e) => firstTimeBack(e, given)?.id ?? null);

    const during = body({ marks: [{ ...pain, to: null }] });
    expect(back(during)).toEqual([null, null]);
    const healed = body({ over: [pain] });
    expect(back(healed)).toEqual([pain.id, pain.id]);
    const trained = body({
      ...healed,
      trained: { "barbell-bench-press": on(24, 17).at },
      workouts: [workout(on(24, 17), on(24, 18))],
    });
    expect(back(trained)).toEqual([null, pain.id]);
    const deleted = body({ over: [pain] });
    expect(back(deleted)).toEqual([pain.id, pain.id]);
    const again = body({ over: [pain], marks: [hurt("front-delts", on(25), null)] });
    expect(back(again)).toEqual([null, null]);
    expect([bench, overhead].map((e) => stateToday(e, again, TODAY))).toEqual(["hurt", "hurt"]);
  });
});

/**
 * The rule a second time, slow and straight from its text: it walks through everything that
 * happened, from the start. What changes which exercise is written by hand, not asked from the app.
 */
describe("random chains", () => {
  const LIFTS = {
    overhead,
    bench,
    row: lift("barbell-bent-over-row"),
    deadlift: lift("barbell-deadlift"),
    squat,
    pushdown: lift("cable-triceps-pushdown"),
  };
  type Name = keyof typeof LIFTS;
  const NAMES = Object.keys(LIFTS) as Name[];
  const keyOf = (name: Name): string => LIFTS[name].catalogId!;

  /** The exercises that are left out or lighter with this pain or injury alone. */
  const CHANGES = {
    "front-delts": ["overhead", "bench", "row"],
    "rotator-cuff": ["overhead", "bench", "row"],
    triceps: ["overhead", "bench", "pushdown"],
    forearms: ["overhead", "bench", "row", "deadlift", "pushdown"],
    chest: ["bench"],
    "lower-back": ["overhead", "row", "deadlift", "squat"],
    quads: ["deadlift", "squat"],
    shoulder: ["overhead", "bench", "row"],
    arm: ["overhead", "bench", "row", "deadlift", "pushdown"],
    back: ["overhead", "row", "deadlift", "squat"],
    knee: ["deadlift", "squat"],
  } satisfies Partial<Record<Muscle | InjuryArea, Name[]>>;
  type Place = keyof typeof CHANGES;
  const AREAS = ["shoulder", "arm", "back", "knee"] as const;
  const MUSCLES = [
    "front-delts",
    "rotator-cuff",
    "triceps",
    "forearms",
    "chest",
    "lower-back",
    "quads",
  ] as const;

  type Entry = Mark | Injury;
  type Workout = { start: Moment; end: Moment; names: Name[] };

  const changes = (entry: Entry, name: Name): boolean => {
    if ("kind" in entry && entry.kind === "sore") return false;
    const place = ("area" in entry ? entry.area : entry.muscle) as Place;
    return (CHANGES[place] as Name[]).includes(name);
  };

  function slow(name: Name, entries: Entry[], workouts: Workout[]): string | null {
    type Event = { at: string; happens: () => void };
    const open = new Set<Entry>();
    const metWorkout = new Set<Entry>();
    let waiting: Entry[] = [];
    const events: Event[] = [];
    for (const entry of entries) {
      events.push({ at: entry.from.at, happens: () => open.add(entry) });
      const { to } = entry;
      if (!to) continue;
      events.push({
        at: to.at,
        happens: () => {
          open.delete(entry);
          const mistake = entry.from.day === to.day && !metWorkout.has(entry);
          if (!mistake && changes(entry, name)) waiting.push(entry);
        },
      });
    }
    for (const { start, end, names } of workouts) {
      let before: Entry[] = [];
      events.push({ at: start.at, happens: () => (before = [...waiting]) });
      events.push({
        at: end.at,
        happens: () => {
          for (const entry of open) metWorkout.add(entry);
          // What healed during the workout still has to come back
          if (names.includes(name)) waiting = waiting.filter((entry) => !before.includes(entry));
        },
      });
    }
    events.sort((a, b) => (a.at < b.at ? -1 : 1));
    for (const { happens } of events) happens();
    if ([...open].some((entry) => changes(entry, name))) return null;
    return waiting.at(-1)?.id ?? null;
  }

  const bodyOf = (entries: Entry[], workouts: Workout[]): Body => {
    const trained: Body["trained"] = {};
    for (const { start, names } of workouts)
      for (const name of names) trained[keyOf(name)] = start.at;
    const open = entries.filter(({ to }) => !to);
    return body({
      marks: open.filter((entry): entry is Mark => "muscle" in entry),
      injuries: open.filter((entry): entry is Injury => "area" in entry),
      over: entries.filter(({ to }) => to),
      trained,
      workouts: workouts.map(({ start, end }) => workout(start, end)),
    });
  };

  /** The same numbers from 0 to 1 on every run (mulberry32). */
  function seeded(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  it("agrees with a slow walk through all events, 5,000 times", () => {
    const random = seeded(20261228);
    const below = (count: number) => Math.floor(random() * count);
    const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
    const seen = { none: 0, mark: 0, injury: 0, deletedBack: 0, healedInWorkout: 0 };

    for (let chain = 0; chain < 5000; chain++) {
      let now = Date.parse("2026-12-01T06:00:00.000Z");
      /** One to eight hours later, so that several things happen on one day. */
      const later = (): Moment => {
        now += (1 + below(8)) * 3_600_000;
        const at = new Date(now).toISOString();
        return { day: at.slice(0, 10), at };
      };
      const entries: Entry[] = [];
      const workouts: Workout[] = [];
      const story: string[] = [];
      let id = 0;
      const close = (isIt: (entry: Entry) => boolean): boolean => {
        const open = entries.filter((entry) => !entry.to && isIt(entry));
        if (open.length === 0) return false;
        const entry = pick(open);
        entries[entries.indexOf(entry)] = { ...entry, to: later() };
        story.push(`close ${entry.id}`);
        return true;
      };
      const steps = {
        mark: () => {
          const muscle = pick(MUSCLES);
          if (entries.some((entry) => !entry.to && "muscle" in entry && entry.muscle === muscle))
            return;
          const kind = random() < 0.2 ? "sore" : "hurt";
          entries.push({ id: `${muscle}-${id++}`, muscle, kind, from: later(), to: null });
          story.push(`${kind} ${muscle}`);
        },
        injure: () => {
          const area = pick(AREAS);
          const side = pick(["left", "right", null] as const);
          if (entries.some((e) => !e.to && "area" in e && e.area === area && e.side === side))
            return;
          entries.push({ ...injury(area, side, later(), null), id: `${area}-${id++}` });
          story.push(`injure ${area}`);
        },
        close: () => close((entry) => "muscle" in entry),
        heal: () => close((entry) => "area" in entry),
        train: () => {
          const names = [pick(NAMES)];
          const start = later();
          story.push(`train ${names.join()}`);
          if (random() < 0.2 && close(() => true)) seen.healedInWorkout++;
          workouts.push({ start, end: later(), names });
        },
        remove: () => {
          if (workouts.length === 0) return;
          const before = NAMES.map((name) => slow(name, entries, workouts));
          workouts.splice(below(workouts.length), 1);
          story.push("delete a workout");
          const after = NAMES.map((name) => slow(name, entries, workouts));
          if (after.some((entry, at) => entry && !before[at])) seen.deletedBack++;
        },
      };
      const kinds = [
        "mark",
        "mark",
        "injure",
        "close",
        "close",
        "heal",
        "train",
        "train",
        "remove",
      ];
      for (let step = 0; step < 20; step++) {
        steps[pick(kinds) as keyof typeof steps]();
        const given = bodyOf(entries, workouts);
        const answers = NAMES.map((name) => firstTimeBack(LIFTS[name], given)?.id ?? null);
        const expected = NAMES.map((name) => slow(name, entries, workouts));
        // The story only shows when they differ
        if (answers.join() !== expected.join())
          expect({ story, answers }).toEqual({ story, answers: expected });
        for (const answer of expected) {
          if (!answer) seen.none++;
          else if (AREAS.some((area) => answer.startsWith(`${area}-`))) seen.injury++;
          else seen.mark++;
        }
      }
    }
    // Everything came up often enough to say something
    for (const [what, times] of Object.entries(seen))
      expect([what, times > 300]).toEqual([what, true]);
  });
});
