import { type NavigationProp, useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { AppState, type AppStateStatus, Text } from "react-native";
import { byId, type Muscle } from "../src/catalog/types";
import { type Injury, type Mark, type Moment, momentOf, musclesOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { StillHurts } from "../src/screens/StillHurts";
import { Train } from "../src/screens/Train";
import type { BodyServices } from "../src/services/bodyTypes";
import { liveBody } from "../src/services/liveBody";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { mockPlan } from "../src/services/mockPlan";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const SHOULDERS = musclesOf("shoulder");
const NO = "No, it is gone";
const YES = "Yes, still";

const at = (day: number, hour = 10) => new Date(2026, 11, day, hour);
const on = (day: number): Moment => momentOf(at(day));
const hurt = (muscle: Muscle, day = 26): Mark => ({
  id: `mark-${muscle}`,
  muscle,
  kind: "hurt",
  from: on(day),
  to: null,
});
const shoulders = (day = 26) => SHOULDERS.map((muscle) => hurt(muscle, day));

const routine: Routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
  exercises: [routineExercise(byId(BENCH)!)],
};
const set = (kg: number, reps: number) => ({
  ...{ kg, reps, seconds: null, meters: null, warmup: false, setType: null },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
});
const asked = [10, 9, 9].map((reps) => ({ kg: 40, reps, seconds: null }));
const benched: WorkoutRecord = {
  ...{ id: "w1", date: "2026-12-23", name: "Upper", sport: "lift", routineId: "r1" },
  ...{ startedAt: "2026-12-23T10:00:00.000Z", finishedAt: "2026-12-23T11:00:00.000Z" },
  ...{ feel: "ok", pain: false },
  exercises: [
    {
      ...{ entryId: "e1", key: BENCH, name: "Bench press", supersetGroup: null, state: null },
      ...{ program: false, planned: 3, asked, full: asked, pain: null },
      sets: [set(40, 10), set(40, 9), set(40, 9)],
    },
  ],
};

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
let body: BodyServices;
let workout: WorkoutServices;
let wake: ((state: AppStateStatus) => void)[] = [];
let navigation: NavigationProp<any>;

beforeEach(async () => {
  jest.useFakeTimers({
    now: at(27),
    doNotFake: [
      ...(["setTimeout", "clearTimeout", "setInterval", "clearInterval"] as const),
      ...(["setImmediate", "clearImmediate", "nextTick", "queueMicrotask"] as const),
      ...(["requestAnimationFrame", "cancelAnimationFrame", "performance"] as const),
    ],
  });
  wake = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    wake.push(listener as (state: AppStateStatus) => void);
    return { remove: () => (wake = wake.filter((one) => one !== listener)) } as never;
  });
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  db.close();
});

const save = (...values: (Mark | Injury)[]) =>
  store.write(
    values.map((value) => ({
      kind: "area" in value ? ("injury" as const) : ("mark" as const),
      id: value.id,
      value,
    })),
  );

function Question() {
  const own = useNavigation<NavigationProp<any>>();
  useEffect(() => {
    navigation = own;
  }, [own]);
  return <StillHurts />;
}

async function draw(
  change: (real: BodyServices) => Partial<BodyServices> = () => ({}),
  Screen = Question,
) {
  const real = liveBody(store, mockExercises());
  body = { ...real, ...change(real) };
  workout = liveWorkout(store, body);
  const view = drawScreen(Screen, { YourBody: () => <Text>Away</Text> }, { body, workout });
  await moment();
  return view;
}
const press = async (name: string) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const question = () => screen.queryByText(/still hurt\?$/)?.props.children ?? null;
const sleepUntil = async (day: number) => {
  jest.setSystemTime(at(day, 7));
  await act(async () => wake.forEach((listener) => listener("active")));
  await moment();
};
const read = () => body.read(momentOf(new Date()).day);
const open = async () => (await read()).marks.map(({ muscle }) => muscle).sort();

test("a pain that was marked today isn't asked about", async () => {
  await save(...shoulders(27));
  await draw();
  expect(question()).toBeNull();
});

test("from the day after, Train asks if it still hurts", async () => {
  await save(...shoulders());
  await draw(undefined, Train);
  expect(question()).toBe("Do your shoulders still hurt?");
});

test("an injury isn't asked about", async () => {
  await save({
    ...{ id: "i1", area: "shoulder", side: "left", cleared: null },
    ...{ from: on(20), to: null },
  });
  await draw();
  expect(question()).toBeNull();
});

test("one name without an s takes Does, and more names take Do", async () => {
  await save(hurt("chest"));
  const view = await draw();
  expect(question()).toBe("Does your chest still hurt?");
  view.unmount();
  await save(...shoulders(), hurt("lats", 25), hurt("upper-back", 25));
  await draw();
  expect(question()).toBe("Do your back, chest and shoulders still hurt?");
});

test("Yes, still keeps the marks and asks again the next day", async () => {
  await save(...shoulders());
  const view = await draw();
  await press(YES);
  expect(question()).toBeNull();
  expect(screen.getByText("We keep leaving it out")).toBeOnTheScreen();
  expect((await read()).marks.map(({ from }) => from.day)).toEqual(Array(4).fill("2026-12-26"));

  view.unmount();
  store = await openStore(db);
  await draw();
  expect(question()).toBeNull();
  expect(await body.lastAnswer()).toBe("2026-12-27");

  await sleepUntil(28);
  expect(question()).toBe("Do your shoulders still hurt?");
});

test("No, it is gone closes them, the first time back is lighter, and Undo opens them", async () => {
  await store.write([{ kind: "workout", id: benched.id, value: benched }]);
  await save(...shoulders());
  await draw();
  await press(NO);
  expect(question()).toBeNull();
  expect(await open()).toEqual([]);
  expect((await read()).over).toHaveLength(4);
  const view = await workout.prepare(routine, "2026-12-27", []);
  expect(view.targets[BENCH]?.sets.map(({ kg }) => kg)).toEqual([35, 35, 35]);
  expect(screen.getByText("Good. The first time back is lighter")).toBeOnTheScreen();

  await press("Undo");
  expect(await open()).toEqual([...SHOULDERS].sort());
  expect(question()).toBe("Do your shoulders still hurt?");
});

test("No leaves a pain of today as it is", async () => {
  await save(hurt("chest"), hurt("lats", 27));
  await draw();
  expect(question()).toBe("Does your chest still hurt?");
  await press(NO);
  expect(await open()).toEqual(["lats"]);
});

test("No doesn't close a pain that was taken off and marked again today", async () => {
  await save(hurt("chest"), hurt("lats"));
  await draw();
  await body.unmark(["chest"], on(27));
  await body.mark(["chest"], "hurt", on(27));
  await press(NO);
  expect(await open()).toEqual(["chest"]);
});

test.each([YES, NO])("two quick taps on %s give one answer", async (name) => {
  await save(hurt("chest"));
  const answers: string[] = [];
  await draw((real) => ({
    stillHurts: (day) => (answers.push("yes"), real.stillHurts(day)),
    unmark: (muscles, now) => (answers.push("no"), real.unmark(muscles, now)),
  }));
  fireEvent.press(screen.getByRole("button", { name }));
  fireEvent.press(screen.getByRole("button", { name: name === YES ? NO : YES }));
  await moment();
  expect(answers).toEqual([name === YES ? "yes" : "no"]);
});

test.each([YES, NO])("%s that can't be saved says so, and the question stays", async (name) => {
  await save(hurt("chest"));
  const fail = async () => {
    throw new Error("disk error");
  };
  await draw(() => ({ stillHurts: fail, unmark: fail }));
  await press(name);
  expect(screen.getByText("That couldn’t be saved. Try again.")).toBeOnTheScreen();
  expect(question()).toBe("Does your chest still hurt?");
});

test("an Undo that fails says where to mark the pain again", async () => {
  await save(hurt("chest"));
  await draw((real) => ({
    unmark: async (muscles, now) => {
      await real.unmark(muscles, now);
      return {
        undo: async () => {
          throw new Error("disk error");
        },
      };
    },
  }));
  await press(NO);
  await press("Undo");
  expect(
    screen.getByText("That couldn’t be undone. Mark it again in Your body, under Progress."),
  ).toBeOnTheScreen();
});

test("a pain that was taken off on another screen isn't asked about on the way back", async () => {
  await save(hurt("chest"));
  await draw();
  await act(async () => navigation.navigate("YourBody"));
  await body.unmark(["chest"], on(27));
  await act(async () => navigation.goBack());
  await moment();
  expect(question()).toBeNull();
});

test("there is no question while a workout runs", async () => {
  await save(hurt("chest"));
  await draw();
  await act(async () => {
    const squat = routineExercise(byId("barbell-back-squat")!);
    await workout.start({ ...routine, exercises: [squat] }, "2026-12-27", []);
  });
  await moment();
  expect(workout.running()).not.toBeNull();
  expect(question()).toBeNull();
});

/** As in the app, the workout is on a screen above Train, and Train is read again on the way back. */
const trainAfter = async (work: () => Promise<void>) => {
  await act(async () => navigation.navigate("YourBody"));
  await act(work);
  await act(async () => navigation.goBack());
  await moment();
};

const squats: Routine = { ...routine, exercises: [routineExercise(byId("barbell-back-squat")!)] };
const answers = { feel: null, hurt: null, repeat: [] };

/** A workout on the 27th in which the person says "It hurts" about the shoulder. */
async function sayInWorkout() {
  await workout.start(squats, "2026-12-27", []);
  const { key } = workout.running()!.session.exercises[0]!;
  return { key, said: await workout.hurts(key, "shoulder", "2026-12-27") };
}

test.each(["finished", "thrown away"])(
  "It hurts in a workout that is %s is the answer for its muscles that day",
  async (end) => {
    await save(...shoulders(), hurt("chest"));
    await draw();
    await trainAfter(async () => {
      await sayInWorkout();
      if (end === "finished") await workout.finish(answers, "2026-12-27");
      else await workout.discard();
    });
    expect(question()).toBe("Does your chest still hurt?");
    await press(NO);
    expect(await open()).toEqual([...SHOULDERS].sort());

    await sleepUntil(28);
    expect(question()).toBe("Do your shoulders still hurt?");
    expect((await read()).marks.map(({ from }) => from.day)).toEqual(Array(4).fill("2026-12-26"));
  },
);

test("It hurts at Finish is the answer for its muscles that day", async () => {
  await save(...shoulders());
  await draw();
  await trainAfter(async () => {
    await workout.start(squats, "2026-12-27", []);
    const { key } = workout.running()!.session.exercises[0]!;
    await workout.finish({ ...answers, hurt: [{ key, area: "shoulder" }] }, "2026-12-27");
  });
  expect(question()).toBeNull();

  await sleepUntil(28);
  expect(question()).toBe("Do your shoulders still hurt?");
});

test("It hurts that was taken back is no answer", async () => {
  await save(...shoulders());
  await draw();
  await trainAfter(async () => {
    const { said } = await sayInWorkout();
    await said.undo();
    await workout.discard();
  });
  expect(question()).toBe("Do your shoulders still hurt?");
});

test("Your plan shows the workout as it is after No, and after Undo", async () => {
  const shared = openStore(createRawTestDb());
  const own = await shared;
  const routines = liveRoutines(own);
  await routines.save(routine);
  const plan = mockPlan(
    {
      plan: {
        ...{ start: "2026-12-20", order: [routine.id], daysPerWeek: 3 },
        ...{ mode: "in-order" as const, weekday: {} },
      },
    },
    own,
  );
  await save(hurt("chest"));
  body = liveBody(store, mockExercises());
  workout = liveWorkout(store, body);
  drawScreen(Train, {}, { body, workout, routines, plan });
  await moment();
  expect(screen.getByText("Not today")).toBeOnTheScreen();

  await press(NO);
  expect(screen.queryByText("Not today")).toBeNull();
  await press("Undo");
  expect(screen.getByText("Not today")).toBeOnTheScreen();
});
