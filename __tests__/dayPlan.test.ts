import { byId, CATALOG, MUSCLES } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { isHelp } from "../src/core/assisted";
import { musclesOf, NO_BODY } from "../src/core/body";
import type { Body, Injury, InjuryArea, Mark, Side } from "../src/core/body";
import {
  BACK_LIGHT,
  BACK_OUT,
  BAR_ON_BACK,
  CARE,
  dayPlan,
  GRIP,
  KNEE_LIGHT,
  leftOut,
  lightWhy,
  SHOULDER_LIGHT,
  SHOULDER_OUT,
  SHRUGS,
  stateToday,
  WRIST,
} from "../src/core/dayPlan";
import { routineExercise } from "../src/core/routineTypes";
import type { ExerciseMuscles, Routine, RoutineExercise } from "../src/core/routineTypes";
import type { DayItem, TargetSet } from "../src/core/targetTypes";

const TODAY = "2026-12-27";
const FROM = { day: "2026-12-20", at: "2026-12-20T12:00:00.000Z" };

const injury = (area: InjuryArea, side: Side | null = null): Injury => ({
  id: `${area}-${side}`,
  area,
  side,
  cleared: null,
  from: FROM,
  to: null,
});
const mark = (kind: Mark["kind"], muscle: Muscle): Mark => ({
  id: `${kind}-${muscle}`,
  muscle,
  kind,
  from: { day: TODAY, at: `${TODAY}T08:00:00.000Z` },
  to: null,
});
const body = (parts: Partial<Body>): Body => ({ ...NO_BODY, ...parts });
const hurts = (...muscles: Muscle[]) => body({ marks: muscles.map((each) => mark("hurt", each)) });

const LEFT = body({ injuries: [injury("shoulder", "left")] });
const BOTH = body({ injuries: [injury("shoulder", "right"), injury("shoulder", "left")] });
const LEFT_AND_PAIN = body({ ...LEFT, marks: [mark("hurt", "rotator-cuff")] });
const BACK = body({ injuries: [injury("back")] });
const KNEE = body({ injuries: [injury("knee", "right")] });

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const own = (muscles: ExerciseMuscles | null): RoutineExercise =>
  routineExercise({ id: "own-1", name: "My press", muscles, equipment: [], metric: "weight" });
const ownPress = own({ main: ["front-delts", "side-delts", "rear-delts"], helping: ["triceps"] });

const routine = (...exercises: RoutineExercise[]): Routine => ({
  id: "r1",
  name: "Upper",
  folder: null,
  sport: "lift",
  exercises,
});
const keyOf = (e: RoutineExercise): string => e.catalogId ?? e.ownId ?? "";
const setsOf = (...weights: number[]): TargetSet[] =>
  weights.map((kg) => ({ kg, reps: 10, seconds: null }));

function planOf(e: RoutineExercise, on: Body, weights: number[] = [0, 0, 0]) {
  const plan = dayPlan(routine(e), on, TODAY, { [keyOf(e)]: setsOf(...weights) }, []);
  const [item] = plan.items;
  if (!item) throw new Error("No item");
  return { item, changes: plan.changes };
}

type Row = [
  name: string,
  on: Body,
  exercise: RoutineExercise,
  weights: number[],
  expected: Partial<Omit<DayItem, "sets">> & { kg?: number[] | null },
];
const three = (kg: number) => [kg, kg, kg];
/** An injury leaves it out, and a pain alone only makes it lighter. */
function expectBad(e: RoutineExercise, on: Body, isOut = on.injuries.length > 0) {
  expect(leftOut(e, on)).toBe(isOut);
  expect(planOf(e, on).item.kind).toBe(isOut ? "out" : "light");
}
const ASK_LEFT = "This loads your left shoulder. Do it anyway?";
const ASK_BACK = "This loads your back. Do it anyway?";
const bench = lift("barbell-bench-press");

const ROWS: Row[] = [
  [
    "left shoulder injury, bench press",
    LEFT,
    bench,
    three(62.5),
    {
      kind: "light",
      kg: three(55),
      ask: null,
      why: "This also works your left shoulder, so do 55 kg today. Stop if it hurts.",
      because: "This also works your left shoulder",
    },
  ],
  [
    "left shoulder injury, overhead press",
    LEFT,
    lift("barbell-overhead-press"),
    three(40),
    {
      kind: "out",
      kg: null,
      ask: ASK_LEFT,
      because: null,
      why: "It loads your left shoulder, so we leave it out until you say that it is healed.",
    },
  ],
  [
    "both shoulders injured, overhead press",
    BOTH,
    lift("barbell-overhead-press"),
    three(40),
    {
      kind: "out",
      ask: "This loads both shoulders. Do it anyway?",
      why: "It loads both shoulders, so we leave it out until you say that they are healed.",
    },
  ],
  [
    "both shoulders injured, bench press",
    BOTH,
    bench,
    three(62.5),
    {
      kind: "light",
      why: "This also works both shoulders, so do 55 kg today. Stop if it hurts.",
    },
  ],
  [
    "left shoulder injury, bench press in GZCLP",
    LEFT,
    { ...bench, program: { kind: "t1" } },
    three(85),
    { kind: "light", kg: three(75) },
  ],
  [
    "left shoulder injury, three weights",
    LEFT,
    bench,
    [65, 75, 85],
    {
      kind: "light",
      kg: [57.5, 67.5, 75],
      why: "This also works your left shoulder, so do 57.5, 67.5 and 75 kg today. Stop if it hurts.",
    },
  ],
  [
    "left shoulder injury, push-up",
    LEFT,
    lift("push-up"),
    three(0),
    {
      kind: "light",
      kg: null,
      why: "This also works your left shoulder. Do fewer reps, and stop if it hurts.",
    },
  ],
  [
    "left shoulder injury, dip",
    LEFT,
    lift("triceps-dip"),
    three(0),
    { kind: "out", ask: ASK_LEFT },
  ],
  [
    "left shoulder injury, band external rotation",
    LEFT,
    lift("band-external-rotation"),
    three(0),
    { kind: "light", kg: null, ask: null, why: "Keep it light. Stop if it hurts." },
  ],
  [
    "left shoulder injury, external rotation with a dumbbell",
    LEFT,
    lift("dumbbell-standing-external-rotation"),
    three(10),
    { kind: "light", kg: three(8), why: "Keep it light. Stop if it hurts." },
  ],
  [
    "left shoulder injury and pain, band external rotation",
    LEFT_AND_PAIN,
    lift("band-external-rotation"),
    three(0),
    {
      kind: "light",
      ask: null,
      why: "Your shoulders hurt. Do fewer reps, and stop if it hurts.",
    },
  ],
  [
    "left shoulder injury and pain, scapular push-up",
    LEFT_AND_PAIN,
    lift("scapular-push-up"),
    three(0),
    {
      kind: "light",
      ask: null,
      why: "Your shoulders hurt. Do fewer reps, and stop if it hurts.",
    },
  ],
  [
    "shoulder and back injury, prone Y-T-W raise",
    body({ injuries: [injury("shoulder", "left"), injury("back")] }),
    lift("prone-y-t-w-raise"),
    three(0),
    { kind: "out", ask: ASK_BACK },
  ],
  ...[
    "barbell-deadlift",
    "barbell-romanian-deadlift",
    "kettlebell-swing",
    "kettlebell-single-arm-snatch",
    "barbell-clean-and-press",
    "barbell-sumo-deadlift-high-pull",
  ].map((id): Row => [
    `back injury, ${id}`,
    BACK,
    lift(id),
    three(40),
    { kind: "out", ask: ASK_BACK },
  ]),
  [
    "back injury, hip thrust",
    BACK,
    lift("barbell-hip-thrust"),
    three(60),
    { kind: "planned", muscle: null, why: "", because: null, kg: null, ask: null },
  ],
  [
    "back injury, hack squat",
    BACK,
    lift("barbell-hack-squat"),
    three(62.5),
    {
      kind: "light",
      muscle: "lower-back",
      kg: three(55),
      why: "This also works your back, so do 55 kg today. Stop if it hurts.",
    },
  ],
  [
    "back injury, farmer's walk",
    BACK,
    lift("dumbbell-farmers-walk"),
    three(20),
    {
      kind: "light",
      muscle: "lower-back",
      kg: three(18),
      why: "This also works your back, so do 18 kg today. Stop if it hurts.",
    },
  ],
  [
    "lower back hurts, hack squat",
    hurts("lower-back"),
    lift("barbell-hack-squat"),
    three(62.5),
    { kind: "light", kg: three(55) },
  ],
  [
    "lats hurt, Romanian deadlift",
    hurts("lats"),
    lift("barbell-romanian-deadlift"),
    three(60),
    { kind: "planned" },
  ],
  [
    "traps hurt, Romanian deadlift",
    hurts("traps"),
    lift("barbell-romanian-deadlift"),
    three(60),
    { kind: "light", ask: null, why: "Your back hurts, so do 52.5 kg today. Stop if it hurts." },
  ],
  [
    "chest hurts, bench press",
    hurts("chest"),
    bench,
    three(40),
    { kind: "light", ask: null, why: "Your chest hurts, so do 35 kg today. Stop if it hurts." },
  ],
  [
    "front delts hurt, bench press",
    hurts("front-delts"),
    bench,
    three(40),
    {
      kind: "light",
      kg: three(35),
      why: "This also works your shoulders, so do 35 kg today. Stop if it hurts.",
    },
  ],
  [
    "rotator cuff hurts, dip",
    hurts("rotator-cuff"),
    lift("triceps-dip"),
    three(0),
    { kind: "light", ask: null, muscle: "rotator-cuff" },
  ],
  [
    "triceps sore, bench press",
    body({ marks: [mark("sore", "triceps")] }),
    bench,
    three(40),
    { kind: "planned" },
  ],
  [
    "left shoulder injury, dumbbell bench press",
    LEFT,
    lift("dumbbell-bench-press"),
    three(20),
    { kind: "light", kg: three(18) },
  ],
  [
    "left shoulder injury, own shoulder press",
    LEFT,
    ownPress,
    three(20),
    { kind: "out", ask: ASK_LEFT, key: "own-1" },
  ],
  [
    "left shoulder injury, own exercise without muscles",
    LEFT,
    own(null),
    three(20),
    {
      kind: "planned",
      kg: null,
      why: "We don't know which muscles this uses. Check if it loads your left shoulder.",
    },
  ],
  [
    "back injury, assisted chin-up",
    BACK,
    lift("assisted-chin-up", { stepKg: 5 }),
    three(30),
    {
      kind: "light",
      kg: three(35),
      why: "This also works your back, so take 35 kg of help today. Stop if it hurts.",
    },
  ],
  [
    "left shoulder injury, bench press without a history",
    LEFT,
    bench,
    three(0),
    {
      kind: "light",
      why: "This also works your left shoulder. Start light, and stop if it hurts.",
    },
  ],
  [
    "left shoulder injury, bench press with the empty bar",
    LEFT,
    bench,
    three(20),
    {
      kind: "light",
      kg: three(20),
      why: "This also works your left shoulder, so use an empty bar, or a lighter one. Stop if it hurts.",
    },
  ],
  [
    "triceps hurt, bench press with the empty bar",
    hurts("triceps"),
    bench,
    three(20),
    {
      kind: "light",
      why: "This also works your arms, so use an empty bar, or a lighter one. Stop if it hurts.",
    },
  ],
];

describe("dayPlan", () => {
  it.each(ROWS)("%s", (_name, on, exercise, weights, { kg, ...expected }) => {
    const { item } = planOf(exercise, on, weights);
    expect(item).toMatchObject(expected);
    if (kg !== undefined) expect(item.sets?.map((set) => set.kg) ?? null).toEqual(kg);
  });

  it.each(ROWS)("agrees with leftOut and stateToday: %s", (_name, on, exercise, weights) => {
    const { item } = planOf(exercise, on, weights);
    expect(leftOut(exercise, on)).toBe(item.kind === "out");
    expect(stateToday(exercise, on, TODAY) === null).toBe(item.kind === "planned");
  });

  it.each(ROWS)("names no percentage: %s", (_name, on, exercise, weights) => {
    expect(planOf(exercise, on, weights).item.why).not.toContain("%");
  });

  it("gives the state that decides", () => {
    expect(stateToday(bench, LEFT, TODAY)).toBe("injury");
    expect(stateToday(bench, hurts("chest"), TODAY)).toBe("hurt");
    expect(stateToday(lift("band-external-rotation"), LEFT_AND_PAIN, TODAY)).toBe("hurt");
  });

  it("names an injury before a pain when both make it lighter", () => {
    const on = body({ ...BACK, marks: [mark("hurt", "abs")] });
    expect(stateToday(lift("dumbbell-farmers-walk"), on, TODAY)).toBe("injury");
  });

  it("names every injury of an exercise that we don't know", () => {
    const on = body({ injuries: [...BOTH.injuries, injury("back"), injury("other")] });
    expect(planOf(own(null), on).item.why).toBe(
      "We don't know which muscles this uses. Check if it loads both shoulders, your back and your injury.",
    );
  });

  it("holds a plank shorter", () => {
    expect(planOf(lift("plank"), hurts("abs")).item).toMatchObject({
      kind: "light",
      why: "Your abs hurt. Hold it shorter, and stop if it hurts.",
    });
    const plank = lift("plank", { muscles: { main: ["glutes"], helping: ["abs"] } });
    expect(planOf(plank, hurts("abs")).item).toMatchObject({
      sets: null,
      why: "This also works your abs. Hold it shorter, and stop if it hurts.",
    });
  });

  it("has every item in order, and only what changed in changes", () => {
    const exercises = [lift("barbell-overhead-press"), lift("barbell-back-squat"), bench];
    const targets = { "barbell-bench-press": setsOf(40) };
    const { items, changes } = dayPlan(routine(...exercises), LEFT, TODAY, targets, []);
    expect(items.map(({ kind }) => kind)).toEqual(["out", "planned", "light"]);
    expect(changes).toEqual([
      {
        key: "barbell-overhead-press",
        name: exercises[0]?.name,
        kind: "out",
        why: items[0]?.why,
      },
      { key: "barbell-bench-press", name: bench.name, kind: "light", why: items[2]?.why },
    ]);
  });

  it("changes neither the routine nor the targets", () => {
    const given = routine(...ROWS.map(([, , exercise]) => exercise));
    const targets = Object.fromEntries(
      ROWS.map(([, , exercise, weights]) => [keyOf(exercise), setsOf(...weights)]),
    );
    const before = structuredClone({ given, targets });
    for (const on of [LEFT, BACK, LEFT_AND_PAIN]) dayPlan(given, on, TODAY, targets, []);
    expect({ given, targets }).toEqual(before);
  });

  it("throws for a pool routine", () => {
    const swim: Routine = { id: "s1", name: "Swim", folder: null, sport: "swim", parts: [] };
    expect(() => dayPlan(swim, LEFT, TODAY, {}, [])).toThrow("swimNow");
  });
});

describe("lightWhy", () => {
  it("says it again for other weights", () => {
    const { item } = planOf(bench, LEFT, three(62.5));
    expect(lightWhy(item.because ?? "", bench, setsOf(47.5))).toBe(
      "This also works your left shoulder, so do 47.5 kg today. Stop if it hurts.",
    );
    const rotation = lift("dumbbell-standing-external-rotation");
    const care = planOf(rotation, LEFT, three(10)).item;
    expect(lightWhy(care.because ?? "", rotation, setsOf(6))).toBe(care.why);
  });

  it("doesn't say to stop when the place has healed", () => {
    expect(lightWhy("Your left shoulder has just healed", bench, setsOf(55))).toBe(
      "Your left shoulder has just healed, so do 55 kg today.",
    );
    expect(lightWhy("Your left shoulder has just healed", bench, setsOf(20))).toBe(
      "Your left shoulder has just healed, so use an empty bar, or a lighter one.",
    );
  });
});

describe("the lists", () => {
  const lists = {
    ...{ CARE, BACK_OUT, BACK_LIGHT, SHOULDER_OUT, SHOULDER_LIGHT, BAR_ON_BACK },
    ...{ KNEE_LIGHT, GRIP, SHRUGS, WRIST },
  };
  it.each(Object.entries(lists))("%s has ids of the catalog, each one once", (_name, ids) => {
    expect(ids.filter((id) => !byId(id))).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has a shoulder exercise in one list only", () => {
    const ids = [...CARE, ...SHOULDER_OUT, ...SHOULDER_LIGHT, ...BAR_ON_BACK];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("a bad shoulder and the exercises where the data doesn't name it", () => {
  const SHOULDER_BODIES: [string, Body][] = [
    ["left shoulder injury", LEFT],
    ["both shoulders injured", BOTH],
    ...musclesOf("shoulder").map((muscle): [string, Body] => [`${muscle} hurts`, hurts(muscle)]),
  ];
  const kinds = (ids: readonly string[], on: Body, wanted: DayItem["kind"][]) =>
    ids.filter((id) => {
      const { kind } = planOf(lift(id), on).item;
      return !wanted.includes(kind) || leftOut(lift(id), on) !== (kind === "out");
    });

  it.each(SHOULDER_BODIES)("%s: both lists count", (_name, on) => {
    expect(kinds(SHOULDER_OUT, on, on.injuries.length ? ["out"] : ["light"])).toEqual([]);
    expect(kinds(SHOULDER_LIGHT, on, ["light"])).toEqual([]);
  });

  // By name, so that an id that goes from the list is noticed
  it.each([
    ...["pull-up", "chin-up", "ring-muscle-up", "dead-hang", "hanging-leg-raise", "back-lever"],
    ...["behind-the-neck-lat-pulldown", "barbell-behind-the-neck-press", "kettlebell-halo"],
    ...["dumbbell-overhead-triceps-extension", "barbell-snatch", "barbell-clean-and-jerk"],
    ...["barbell-overhead-squat", "kettlebell-overhead-carry", "kettlebell-turkish-get-up"],
    ...["barbell-upright-row", "barbell-hang-high-pull", "ring-support-hold", "handstand"],
    ...["triceps-dip", "assisted-chest-dip", "ab-wheel-rollout", "medicine-ball-slam"],
    ...["clap-push-up", "kipping-pull-up", "pec-deck-fly", "dumbbell-fly", "ring-chest-fly"],
    ...["cable-standing-chest-fly", "suspension-chest-fly", "dumbbell-floor-fly"],
  ])("leaves out %s with an injury and with any shoulder muscle that hurts", (id) => {
    for (const [, on] of SHOULDER_BODIES) expectBad(lift(id), on);
    expect(planOf(lift(id), LEFT).item.ask).toBe(ASK_LEFT);
    expect(planOf(lift(id), hurts("rotator-cuff")).item.ask).toBeNull();
    expect(leftOut(lift(id), hurts("calves"))).toBe(false);
  });

  it.each([
    ...["lat-pulldown", "dumbbell-pullover", "cable-straight-arm-pulldown", "barbell-shrug"],
    ...["dumbbell-farmers-walk", "barbell-power-clean", "barbell-front-squat"],
    ...["dumbbell-renegade-row", "dumbbell-incline-curl", "side-plank", "superman"],
    ...["ring-triceps-extension", "cable-low-to-high-woodchop", "childs-pose"],
    ...["barbell-incline-scapular-press", "barbell-frankenstein-squat"],
  ])("makes %s lighter", (id) => {
    for (const [, on] of SHOULDER_BODIES) expect(planOf(lift(id), on).item.kind).toBe("light");
    expect(planOf(lift(id), LEFT).item.because).toBe("This also works your left shoulder");
  });

  it("gives a lighter weight on a pulldown, and more help on an assisted pull-up", () => {
    expect(planOf(lift("lat-pulldown", { stepKg: 2.5 }), LEFT, three(60)).item).toMatchObject({
      sets: setsOf(52.5, 52.5, 52.5),
      why: "This also works your left shoulder, so do 52.5 kg today. Stop if it hurts.",
    });
    expect(planOf(lift("assisted-pull-up", { stepKg: 5 }), LEFT, three(30)).item.why).toBe(
      "This also works your left shoulder, so take 35 kg of help today. Stop if it hurts.",
    );
  });

  it.each([
    ...["barbell-curl", "cable-triceps-pushdown", "leg-press", "barbell-deadlift", "crunch"],
    ...["dumbbell-goblet-squat", "barbell-zercher-squat", "bird-dog", "running"],
  ])("leaves %s as planned", (id) => {
    expect(planOf(lift(id), LEFT).item).toMatchObject({ kind: "planned", why: "" });
  });

  it("leaves out every chest fly of the catalog", () => {
    const flies = CATALOG.filter(
      ({ id, primary }) => /fly|pec-deck/.test(id) && primary.includes("chest"),
    );
    expect(flies).toHaveLength(21);
    expect(flies.filter((fly) => !leftOut(routineExercise(fly), LEFT))).toEqual([]);
  });

  const TURNS_BACK =
    "The bar turns your arm back. If that hurts, take a goblet squat or the leg press.";
  it.each([
    ...["barbell-back-squat", "barbell-low-bar-back-squat", "barbell-hack-squat"],
    ...["barbell-good-morning", "smith-machine-squat", "barbell-reverse-lunge"],
  ])("leaves %s as planned and says what to take instead", (id) => {
    for (const [, on] of SHOULDER_BODIES) {
      const { item, changes } = planOf(lift(id), on, three(60));
      expect(item).toMatchObject({ kind: "planned", why: TURNS_BACK, sets: null, muscle: null });
      expect(changes).toEqual([]);
    }
    expect(planOf(lift(id), hurts("calves")).item.why).toBe("");
  });

  it("says it for every squat, lunge and good morning with the bar on the back", () => {
    const barOnBack = CATALOG.filter(
      ({ id, steps }) =>
        /squat|lunge|good-morning|step-up/.test(id) &&
        /(barbell|smith-machine)/.test(id) &&
        /across your (upper back|upper traps|rear delts)/.test(steps.join(" ")),
    ).map(({ id }) => id);
    expect(barOnBack.length).toBeGreaterThan(20);
    expect(barOnBack.filter((id) => !BAR_ON_BACK.includes(id))).toEqual([]);
  });

  it.each(["dumbbell-lateral-raise", "cable-lateral-raise", "machine-lateral-raise"])(
    "makes %s lighter when only the rotator cuff hurts",
    (id) => {
      const { item } = planOf(lift(id, { stepKg: 2 }), hurts("rotator-cuff"), three(10));
      expect(item).toMatchObject({
        kind: "light",
        sets: setsOf(8, 8, 8),
        why: "This also works your shoulders, so do 8 kg today. Stop if it hurts.",
      });
    },
  );

  it("makes an own shoulder press lighter when only the rotator cuff hurts", () => {
    expect(planOf(ownPress, hurts("rotator-cuff"), three(20)).item.kind).toBe("light");
    expect(planOf(ownPress, hurts("calves"), three(20)).item.kind).toBe("planned");
  });
});

describe("a bad back", () => {
  const BACK_BODIES: [string, Body][] = [
    ["back injury", BACK],
    ...(["lower-back", "upper-back", "traps"] as const).map((muscle): [string, Body] => [
      `${muscle} hurts`,
      hurts(muscle),
    ]),
  ];

  it.each(BACK_BODIES)("%s: standing presses overhead are lighter", (_name, on) => {
    expect(BACK_LIGHT.filter((id) => planOf(lift(id), on).item.kind !== "light")).toEqual([]);
    const { item } = planOf(lift("barbell-overhead-press"), on, three(40));
    expect(item).toMatchObject({
      sets: setsOf(35, 35, 35),
      why: "This also works your back, so do 35 kg today. Stop if it hurts.",
    });
  });

  it("knows every standing press with a bar, a dumbbell or a kettlebell", () => {
    const loads = ["barbell", "smith-machine", "dumbbell", "kettlebell"];
    const planned = CATALOG.filter(
      ({ id, pattern, equipment }) =>
        pattern === "vertical-push" &&
        equipment.some((each) => loads.includes(each)) &&
        planOf(lift(id), BACK).item.kind === "planned",
    ).map(({ id }) => id);
    // Sitting, or with the far end of the bar on the floor
    expect(planned.filter((id) => !/seated|landmine/.test(id))).toEqual(["dumbbell-arnold-press"]);
  });

  it.each(["dumbbell-seated-shoulder-press", "barbell-seated-overhead-press"])(
    "leaves %s as planned with an injury",
    (id) => expect(planOf(lift(id), BACK).item.kind).toBe("planned"),
  );

  // The catalog names no back muscle for these, so only the list leaves them out
  it.each(["kettlebell-windmill", "kettlebell-double-windmill", "kettlebell-bent-press"])(
    "leaves out %s",
    (id) => {
      for (const [, on] of BACK_BODIES) expectBad(lift(id), on);
      expect(planOf(lift(id), BACK).item.ask).toBe(ASK_BACK);
    },
  );
});

describe("an injured knee", () => {
  it("makes the hinges where the knee hardly bends lighter", () => {
    expect(KNEE_LIGHT.filter((id) => planOf(lift(id), KNEE).item.kind !== "light")).toEqual([]);
    expect(KNEE_LIGHT.filter((id) => leftOut(lift(id), KNEE))).toEqual([]);
  });

  it.each([
    ...["barbell-romanian-deadlift", "dumbbell-stiff-leg-deadlift", "barbell-good-morning"],
    ...["back-extension", "kettlebell-swing"],
  ])("makes %s lighter", (id) => {
    const { item } = planOf(lift(id, { stepKg: 2.5 }), KNEE, three(60));
    expect(item).toMatchObject({
      kind: "light",
      ask: null,
      why: "This also works your right knee, so do 52.5 kg today. Stop if it hurts.",
    });
  });

  it.each(["barbell-deadlift", "seated-leg-curl", "lying-leg-curl", "leg-extension", "leg-press"])(
    "leaves out %s",
    (id) => expect(leftOut(lift(id), KNEE)).toBe(true),
  );

  it("leaves them out when a main muscle hurts, or the back or the hip is injured too", () => {
    const romanian = lift("barbell-romanian-deadlift");
    expectBad(romanian, hurts("hamstrings"));
    expectBad(romanian, body({ ...KNEE, marks: [mark("hurt", "hamstrings")] }), false);
    for (const area of ["back", "hip"] as const)
      expect(leftOut(romanian, body({ injuries: [...KNEE.injuries, injury(area)] }))).toBe(true);
  });
});

describe("forearms that hurt, for an elbow or a wrist", () => {
  const FOREARMS = hurts("forearms");

  it.each([
    ...["cable-triceps-pushdown", "barbell-lying-triceps-extension", "barbell-curl"],
    ...["barbell-close-grip-bench-press", "cable-seated-row", "machine-lat-pulldown"],
    ...["barbell-deadlift", "cable-deadlift", "sandbag-bear-hug-carry", "barbell-power-clean"],
    ...["cable-straight-arm-pulldown", "hanging-leg-raise"],
  ])("makes %s lighter", (id) => {
    expect(planOf(lift(id), FOREARMS).item).toMatchObject({
      kind: "light",
      because: "This also works your arms",
      muscle: "forearms",
    });
  });

  it("makes every pull with a strong grip lighter, or leaves it out", () => {
    const pulls = CATALOG.filter(({ id }) =>
      /-row$|pulldown|pull-up|chin-up|deadlift|carry|farmers|clean|snatch|swing$/.test(id),
    ).map(({ id }) => id);
    expect(pulls.length).toBeGreaterThan(150);
    // Nothing to pull or to hold on to
    expect(pulls.filter((id) => planOf(lift(id), FOREARMS).item.kind === "planned")).toEqual([
      "bodyweight-single-leg-deadlift",
      "front-to-back-leg-swing",
      "side-to-side-leg-swing",
    ]);
  });

  it("leaves out a farmer's walk, where the forearms are a main muscle", () => {
    expectBad(lift("dumbbell-farmers-walk"), FOREARMS);
  });

  it("does the same for an own exercise with the biceps", () => {
    expect(planOf(own({ main: ["biceps"], helping: [] }), FOREARMS).item.kind).toBe("light");
  });

  it("counts for an injured arm too", () => {
    const arm = body({ injuries: [injury("arm", "right")] });
    expect(planOf(lift("cable-deadlift"), arm).item).toMatchObject({
      kind: "light",
      because: "This also works your right arm",
    });
    expect(leftOut(lift("barbell-curl"), arm)).toBe(true);
  });

  it.each(["leg-press", "barbell-hip-thrust", "crunch"])("leaves %s as planned", (id) =>
    expect(planOf(lift(id), FOREARMS).item.kind).toBe("planned"),
  );
});

describe("as many reps as you can", () => {
  const last: TargetSet = { kg: 85, reps: 5, seconds: null, orMore: true };
  const target = [...setsOf(65, 75), last];

  it.each([
    ["an injury", LEFT, bench],
    ["a pain", hurts("triceps"), bench],
    ["the shoulder list", LEFT, lift("lat-pulldown")],
    ["a bad back", BACK, lift("barbell-back-squat")],
  ])("is never asked on a lighter day: %s", (_name, on, exercise) => {
    const given = { [keyOf(exercise)]: target };
    const [item] = dayPlan(routine(exercise), on, TODAY, given, []).items;
    expect(item?.kind).toBe("light");
    expect(item?.sets).toHaveLength(3);
    expect(item?.sets?.some((set) => "orMore" in set)).toBe(false);
    expect(item?.sets?.at(-1)).toMatchObject({ reps: 5, seconds: null });
    // The target itself keeps it
    expect(target.at(-1)?.orMore).toBe(true);
  });
});

describe("what a sore shoulder or wrist makes lighter", () => {
  const FOREARMS = hurts("forearms");

  it.each(["barbell-bench-press", "barbell-bent-over-row", "push-up"])(
    "makes %s lighter when one shoulder muscle that only helps or isn't named hurts",
    (id) => {
      for (const muscle of musclesOf("shoulder"))
        expect(planOf(lift(id), hurts(muscle)).item.kind).not.toBe("planned");
    },
  );

  // These turn the arm out and push it back
  it.each([
    ...["doorway-chest-stretch", "stability-ball-chest-stretch", "standing-chest-stretch"],
    ...["foam-roller-seated-chest-stretch", "dynamic-chest-stretch", "wall-biceps-stretch"],
    "band-shoulder-pass-through",
  ])("leaves out %s with a bad shoulder", (id) => {
    for (const on of [LEFT, ...musclesOf("shoulder").map((muscle) => hurts(muscle))])
      expectBad(lift(id), on);
    expect(planOf(lift(id), LEFT).item.ask).toBe(ASK_LEFT);
  });

  it.each([
    ...["barbell-front-squat", "kettlebell-front-squat", "dumbbell-front-squat"],
    ...["barbell-bench-press", "dumbbell-incline-bench-press", "machine-chest-press"],
    ...["push-up", "handstand-push-up", "scapular-push-up", "clap-push-up"],
    ...["high-plank", "plank-shoulder-tap", "mountain-climber", "burpee"],
    ...["dumbbell-walking-lunge", "dumbbell-split-squat", "dumbbell-step-up"],
    "kettlebell-reverse-lunge",
  ])("makes %s lighter when the forearms hurt", (id) => {
    expect(planOf(lift(id), FOREARMS).item).toMatchObject({
      kind: "light",
      muscle: "forearms",
      because: "This also works your arms",
    });
  });

  it("makes every horizontal press and every listed one lighter, or leaves it out", () => {
    const ids = CATALOG.filter(({ pattern }) => pattern === "horizontal-push").map(({ id }) => id);
    expect(
      [...ids, ...WRIST].filter((id) => planOf(lift(id), FOREARMS).item.kind === "planned"),
    ).toEqual([]);
  });

  it.each([
    ...["plank", "weighted-plank", "side-plank", "walking-lunge", "step-up"],
    ...["barbell-walking-lunge", "barbell-frankenstein-squat"],
  ])("leaves %s as planned when the forearms hurt", (id) => {
    expect(planOf(lift(id), FOREARMS).item.kind).toBe("planned");
  });

  it.each(["dumbbell-farmers-walk", "dumbbell-hammer-curl"])(
    "only makes %s lighter when the forearms hurt",
    (id) => expectBad(lift(id), FOREARMS),
  );

  it("still leaves out the floor fly with a bad shoulder", () => {
    expect(leftOut(lift("dumbbell-floor-fly"), LEFT)).toBe(true);
  });

  it("makes every shrug lighter with an injured back", () => {
    const shrugs = CATALOG.filter(({ id }) => /shrug$/.test(id)).map(({ id }) => id);
    expect(shrugs.filter((id) => planOf(lift(id), BACK).item.kind !== "light")).toEqual([]);
    expect(SHRUGS).toEqual(expect.arrayContaining(shrugs));
  });
});

describe("what is too heavy for a bad place, and what stays", () => {
  const FOREARMS = hurts("forearms");

  it.each([
    ...["single-arm-push-up", "archer-push-up", "barbell-press-sit-up"],
    ...["medicine-ball-chest-pass", "medicine-ball-lying-chest-throw"],
    ...["medicine-ball-rotational-throw", "dumbbell-incline-y-raise", "band-y-raise"],
  ])("leaves out %s with a bad shoulder", (id) => {
    for (const on of [LEFT, ...musclesOf("shoulder").map((muscle) => hurts(muscle))])
      expectBad(lift(id), on);
  });

  it.each(["kneeling-plank", "band-press-sit-up"])("makes %s lighter with a bad shoulder", (id) =>
    expect(planOf(lift(id), LEFT).item.kind).toBe("light"),
  );

  it("makes every press overhead lighter when the forearms hurt", () => {
    const presses = CATALOG.filter(({ pattern }) => pattern === "vertical-push");
    expect(presses.length).toBeGreaterThan(50);
    const ids = [
      ...presses.map(({ id }) => id),
      ...["barbell-thruster", "dumbbell-thruster", "kettlebell-thruster", "dumbbell-devil-press"],
      ...["barbell-overhead-squat", "barbell-snatch-balance", "kettlebell-turkish-get-up"],
      ...["kettlebell-windmill", "kettlebell-double-windmill"],
      ...["dumbbell-cuban-press", "barbell-press-sit-up"],
    ];
    expect(ids.filter((id) => planOf(lift(id), FOREARMS).item.kind === "planned")).toEqual([]);
    expect(planOf(lift("barbell-overhead-press"), FOREARMS).item.kind).toBe("light");
  });

  it.each([
    ...["dumbbell-goblet-squat", "kettlebell-goblet-squat", "dumbbell-squat"],
    ...["dumbbell-sumo-squat", "dumbbell-pistol-squat", "dumbbell-cossack-squat"],
  ])("leaves %s as planned when the forearms hurt", (id) => {
    expect(planOf(lift(id), FOREARMS).item.kind).toBe("planned");
  });

  it("makes every lunge and step-up with a weight in the hands lighter when they hurt", () => {
    const ids = CATALOG.filter(({ id }) =>
      /^(dumbbell|kettlebell)-.*(lunge|split-squat|step-up)/.test(id),
    ).map(({ id }) => id);
    expect(ids.length).toBeGreaterThan(10);
    expect(ids.filter((id) => planOf(lift(id), FOREARMS).item.kind === "planned")).toEqual([]);
  });

  it("makes rollouts on the knees lighter with a bad back, and leaves out the standing ones", () => {
    for (const id of ["ab-wheel-rollout", "barbell-rollout", "suspension-fallout"])
      expect(planOf(lift(id), BACK).item.kind).toBe("light");
    for (const id of ["ab-wheel-standing-rollout", "barbell-standing-rollout"])
      expect(leftOut(lift(id), BACK)).toBe(true);
  });

  it("names no squat or leg press that is left out itself", () => {
    const on = body({ ...LEFT, marks: [mark("hurt", "quads")] });
    expectBad(lift("dumbbell-goblet-squat"), on, false);
    expectBad(lift("leg-press"), on, false);
    expect(planOf(lift("barbell-good-morning"), on).item).toMatchObject({
      kind: "planned",
      why: "The bar turns your arm back. Stop if that hurts.",
    });
  });
});

/** The same numbers each time. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

describe("every exercise with every single injury and pain", () => {
  const AREAS: InjuryArea[] = [
    ...(["shoulder", "arm", "back", "hip", "knee", "ankle"] as const),
    ...(["head", "other", "chest", "abs", "lats"] as const),
  ];
  const SHOULDER = musclesOf("shoulder");
  const bodies = [
    ...AREAS.map((area) => ({
      on: body({ injuries: [injury(area, "right")] }),
      bad: musclesOf(area),
    })),
    ...MUSCLES.map((muscle) => ({ on: hurts(muscle), bad: [muscle] })),
  ];

  it("leaves out what an injury loads, and never makes a weight harder", () => {
    const next = random(23);
    const wrong: string[] = [];
    let checked = 0;
    for (const exercise of CATALOG.map(routineExercise)) {
      for (const { on, bad } of bodies) {
        const weights = [1, 2, 3].map(() => Math.ceil(next() * 60) * exercise.stepKg);
        const { item } = planOf(exercise, on, weights);
        const isCare =
          CARE.includes(item.key) && on.injuries.some(({ area }) => area === "shoulder");
        const bendsLittle =
          KNEE_LIGHT.includes(item.key) && on.injuries.some(({ area }) => area === "knee");
        const loadsIt = exercise.muscles?.main.some((muscle) => bad.includes(muscle));
        const helps = exercise.muscles?.helping.some((muscle) => bad.includes(muscle));
        const sign = isHelp(exercise.catalogId) ? -1 : 1;
        const problems = [
          leftOut(exercise, on) !== (item.kind === "out") && "leftOut differs",
          loadsIt &&
            item.kind !== (isCare || bendsLittle || !on.injuries.length ? "light" : "out") &&
            "a main muscle stays",
          helps && item.kind === "planned" && "a helping muscle stays",
          item.kind === "planned" &&
            exercise.muscles?.main.some((muscle) => SHOULDER.includes(muscle)) &&
            bad.some((muscle) => SHOULDER.includes(muscle)) &&
            "a shoulder exercise stays as planned",
          item.sets?.some((set, i) => set.kg * sign > (weights[i] ?? 0) * sign) && "harder",
          item.sets?.some(({ kg }) => kg <= 0) && "no weight left",
          item.kind === "light" && !item.sets !== (exercise.stepKg === 0) && "sets",
          (item.ask !== null) !== (item.kind === "out" && on.injuries.length > 0) && "ask",
          /%|undefined|null|NaN/.test(item.why) && "why",
        ].filter(Boolean);
        checked++;
        if (problems.length) wrong.push(`${item.key}: ${problems.join(", ")}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(checked).toBe(CATALOG.length * 35);
  });
});
