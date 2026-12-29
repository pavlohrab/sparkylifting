import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId, type Muscle } from "../src/catalog/types";
import { dayBefore, type Injury, type Mark, momentOf, musclesOf } from "../src/core/body";
import { PARTS } from "../src/core/poolParts";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Train } from "../src/screens/Train";
import { upNext } from "../src/screens/upNext";
import { planOf } from "../src/screens/poolWords";
import type { RecentSets } from "../src/services/historyTypes";
import { liveBody } from "../src/services/liveBody";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockExercises } from "../src/services/mockExercises";
import { mockHistory } from "../src/services/mockHistory";
import { mockPlan } from "../src/services/mockPlan";
import { mockReminders } from "../src/services/mockReminders";
import { mockServices } from "../src/services/mockServices";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { TRACKED } from "../src/services/remindersTypes";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { LiftingServices } from "../src/services/types";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const INCLINE = "barbell-incline-bench-press";
const TODAY = "2026-12-27";
const now = () => momentOf(new Date(2026, 11, 27, 10));

const lift = (name: string, ...ids: string[]): Routine => ({
  ...{ id: name, name, folder: null, sport: "lift" },
  exercises: ids.map((id) => routineExercise(byId(id)!)),
});
const PUSH = lift("Push", BENCH, INCLINE);
const PULL = lift("Pull", "lat-pulldown", "cable-seated-row");

const record = (date: string, routine: Routine): WorkoutRecord => {
  if (routine.sport !== "lift") throw new Error("a lift");
  const asked = [10, 10, 10, 10].map((reps) => ({ kg: 40, reps, seconds: null }));
  return {
    ...{ id: `${routine.id}-${date}`, date, name: routine.name, sport: "lift" },
    ...{ routineId: routine.id, feel: "ok", pain: false },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    exercises: routine.exercises.map((e) => ({
      ...{ entryId: `${date}-${e.catalogId}`, key: e.catalogId!, name: e.name },
      ...{ supersetGroup: null, state: null, program: false, planned: 4, pain: null },
      ...{ asked, full: asked },
      sets: asked.map((set) => ({
        ...set,
        ...{ meters: null, warmup: false, setType: null, restSeconds: null },
        ...{ rir: null, rpe: null, startedAt: null, completedAt: `${date}T10:30:00.000Z` },
      })),
    })),
  };
};
const did = (muscle: Muscle, sets: number): RecentSets => ({
  key: muscle,
  muscles: { main: [muscle], helping: [] },
  date: dayBefore(TODAY, 2),
  sets,
});
const ABS_DUE = TRACKED.filter((muscle) => muscle !== "abs").map((muscle) => did(muscle, 10));

let store: LocalStore;
let services: LiftingServices;

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date(2026, 11, 27, 10),
    doNotFake: [
      ...(["setTimeout", "clearTimeout", "setInterval", "clearInterval"] as const),
      ...(["setImmediate", "clearImmediate", "nextTick", "queueMicrotask"] as const),
      ...(["requestAnimationFrame", "cancelAnimationFrame", "performance"] as const),
    ],
  });
});
afterEach(() => jest.useRealTimers());

type Given = {
  routines?: Routine[];
  workouts?: WorkoutRecord[];
  marks?: (Mark | Injury)[];
  history?: RecentSets[];
};

const save = (...values: (Mark | Injury)[]) =>
  store.write(
    values.map((value) => ({
      kind: "area" in value ? ("injury" as const) : ("mark" as const),
      id: value.id,
      value,
    })),
  );

async function draw({ routines = [PUSH, PULL], workouts = [], marks = [], history }: Given) {
  store = mockStore();
  await store.write(workouts.map((value) => ({ kind: "workout" as const, id: value.id, value })));
  await save(...marks);
  const saved = liveRoutines(store);
  for (const routine of routines) await saved.save(routine);
  const body = liveBody(store, mockExercises());
  const workout = mockWorkout(store, body);
  const plan = mockPlan(
    {
      plan: {
        ...{ start: "2026-12-01", order: routines.map(({ id }) => id), daysPerWeek: 3 },
        ...{ mode: "in-order", weekday: {} },
      },
    },
    store,
  );
  services = mockServices({
    ...{ routines: saved, body, workout, plan },
    swims: mockSwims({ on: true }, store, body, workout),
    reminders: mockReminders(mockHistory(history ?? []), body),
  });
  const others = { Workout: () => <Text>Workout is open</Text> };
  drawScreen(Train, others, services);
  await moment();
}
const later = () => jest.setSystemTime(Date.now() + 1000);
const press = async (name: string | RegExp) => {
  later();
  fireEvent.press(screen.getAllByRole("button", { name })[0]!);
  await moment();
};
/** Start on the card. A row's says which routine. */
const cardStart = async () => {
  later();
  fireEvent.press(screen.getByLabelText("Start"));
  await moment();
};
const has = (text: string | RegExp) => screen.queryByText(text) !== null;
const button = (name: string | RegExp) => screen.queryByRole("button", { name }) !== null;

// A routine outside the plan, so that Push is still next
const chestTired = [record(dayBefore(TODAY, 1), lift("Chest day", BENCH, INCLINE))];
const injured: Injury = {
  ...{ id: "i", area: "shoulder", side: "left", cleared: null, from: now(), to: null },
};

test("with a tired chest, Do Pull first makes Pull next and keeps the order of the plan", async () => {
  await draw({ workouts: chestTired, history: ABS_DUE });
  expect(has("Push works your chest, shoulders and arms. Pull fits better today.")).toBe(true);
  // One suggestion at a time
  expect(has(/more sets/)).toBe(false);
  await press("Do Pull first");
  expect(screen.getByRole("header", { name: /^Pull is/ })).toBeTruthy();
  expect(button("Do Pull first")).toBe(false);
  expect((await services.plan.read())!.order).toEqual(["Push", "Pull"]);
  await store.write([
    { kind: "workout", id: "today", value: { ...record(TODAY, PULL), id: "today" } },
  ]);
  expect((await upNext(services, TODAY))!.next!.routine.name).toBe("Push");
});

test("Undo after Do Pull first gives Push back", async () => {
  await draw({ workouts: chestTired });
  await press("Do Pull first");
  await press("Undo");
  expect(screen.getByRole("header", { name: "Push is next" })).toBeTruthy();
  expect(button("Do Pull first")).toBe(true);
});

test("with nothing tired, Train says nothing about missed muscles", async () => {
  await draw({ history: ABS_DUE });
  expect(screen.getByRole("header", { name: "Push is next" })).toBeTruthy();
  expect(has(/more sets/)).toBe(false);
  expect(button("Not this week")).toBe(false);
});

const running = () => services.workout.running()!;
/** What a start gives: each exercise as today has it, with its weights. */
const started = () => ({
  items: running().day.items,
  sets: running().session.exercises.map((e) => e.sets.map((s) => [s.kg, s.reps])),
});

test("Start on the card starts what Start on the row starts, also as planned", async () => {
  const workouts = [record(dayBefore(TODAY, 5), PRESSES)];
  await draw({ routines: [PRESSES], marks: [injured], workouts });
  await press("Lighter today");
  await press("Do as planned");
  await press("Do it anyway");
  await press("Close");
  await cardStart();
  expect(has("Workout is open")).toBe(true);
  const fromCard = started();
  expect(fromCard.items.map(({ kind }) => kind)).toEqual(["planned", "out"]);
  await act(async () => {
    await services.workout.discard();
  });
  screen.unmount();

  await draw({ routines: [PRESSES], marks: [injured], workouts });
  await press("Lighter today");
  await press("Do as planned");
  await press("Do it anyway");
  await press("Close");
  await press("Start Press");
  expect(started()).toEqual(fromCard);
});

test("while a workout runs there is no first card", async () => {
  await draw({});
  await act(async () => {
    await services.workout.start(PULL, TODAY, []);
  });
  await moment();
  expect(screen.queryByRole("header", { name: "Push is next" })).toBeNull();
  expect(screen.queryByLabelText("Start")).toBeNull();
  expect(button("Start Push")).toBe(false);
  expect(has("Pull is running")).toBe(false);
  expect(button("Back to Pull")).toBe(false);
});

const PRESSES = lift("Press", "barbell-overhead-press", "dumbbell-shoulder-press");

test("a lighter exercise says that it is lighter today, and no more", async () => {
  await draw({ routines: [PUSH], marks: [injured] });
  await press("Lighter today");
  expect(screen.queryAllByText(/left shoulder|hurts/i)).toHaveLength(0);
  // The button and a row
  expect(screen.getAllByText("Lighter today").length).toBeGreaterThanOrEqual(2);
});

test("Do as planned asks once more for an injury, and Start then does it", async () => {
  await draw({ routines: [PRESSES], marks: [injured] });
  await press("Lighter today");
  expect(screen.getAllByRole("button", { name: "Do as planned" })).toHaveLength(2);
  await press("Do as planned");
  expect(has(/Do it anyway\?$/)).toBe(true);
  await press("Not today");
  await press("Do as planned");
  await press("Do it anyway");
  expect(has("As planned today.")).toBe(true);
  await press("Close");
  await press("Start Press");
  const day = services.workout.running()!.day;
  expect(day.items.map(({ kind }) => kind)).toEqual(["planned", "out"]);
});

test("Undo in the sheet leaves it out again", async () => {
  await draw({ routines: [PRESSES], marks: [injured] });
  await press("Lighter today");
  await press("Do as planned");
  await press("Do it anyway");
  await press("Undo");
  expect(screen.getAllByRole("button", { name: "Do as planned" })).toHaveLength(2);
});

test("a pain marked after Do as planned is not skipped", async () => {
  await draw({ routines: [PRESSES], marks: [injured] });
  await press("Lighter today");
  await press("Do as planned");
  await press("Do it anyway");
  await save(
    ...musclesOf("shoulder").map((muscle): Mark => ({
      id: muscle,
      muscle,
      kind: "hurt",
      from: now(),
      to: null,
    })),
  );
  await press("Close");
  await press("Start Press");
  expect(services.workout.running()).toBeNull();
});

test("a swim that an injury changes gives the reasons of the swim", async () => {
  const swim = {
    ...{ id: "Swim", name: "Swim", folder: null, sport: "swim" },
    parts: [{ ...PARTS.fly.usual }, { ...PARTS.easy.usual }],
  } satisfies Routine;
  await draw({ routines: [swim], marks: [injured] });
  const rows = await services.swims.show(planOf(swim.parts, "team"), TODAY);
  const why = rows.find((row) => row.why)!.why;
  await press("Lighter today");
  await act(async () => {});
  expect(has(why)).toBe(true);
  expect(button("Do as planned")).toBe(false);
});

test("nothing changed and nothing due shows no card and no Lighter today", async () => {
  await draw({});
  expect(button("Lighter today")).toBe(false);
  expect(button(/first$/)).toBe(false);
});

test("a routine that is done today isn't offered again", async () => {
  const curls = lift("Curls", "barbell-curl");
  await draw({ routines: [PUSH, curls], workouts: [...chestTired, record(TODAY, curls)] });
  expect(button("Do Curls first")).toBe(false);
});

test("on a rest day of a plan with fixed days nothing is offered first", async () => {
  await draw({ workouts: chestTired });
  // Today is Sunday, and Push is on Tuesday
  await act(async () => {
    await services.plan.write({
      ...{ start: "2026-12-01", order: ["Push", "Pull"], daysPerWeek: 2 },
      ...{ mode: "fixed", weekday: { Push: 2, Pull: 4 } },
    });
  });
  await moment();
  expect(screen.getByRole("header", { name: "Push is on Tuesday" })).toBeTruthy();
  expect(button("Do Pull first")).toBe(false);
  await cardStart();
  expect(services.workout.running()!.session.name).toBe("Push");
});

test("with a workout that can't be read nothing is offered", async () => {
  const broken = { id: "broken", date: TODAY, sport: "lift" } as unknown as WorkoutRecord;
  await draw({ workouts: [...chestTired, broken] });
  expect(button("Do Pull first")).toBe(false);
});

test("Train asks nothing about a pain of yesterday", async () => {
  await draw({
    routines: [PUSH],
    marks: [
      {
        ...{ id: "m1", muscle: "chest", kind: "hurt" },
        from: momentOf(new Date(2026, 11, 26, 10)),
        to: null,
      },
    ],
  });
  expect(has(/still hurt/)).toBe(false);
});

test("a change that stays also as planned has no Do as planned", async () => {
  const hurt = record(dayBefore(TODAY, 5), PUSH);
  hurt.pain = true;
  hurt.exercises[0]!.pain = { after: 4, bar: [] };
  await draw({ routines: [PUSH], workouts: [hurt] });
  await press("Lighter today");
  expect(has(/it hurt/i)).toBe(false);
  expect(button("Do as planned")).toBe(false);
});

test("a workout whose text can't be read counts as lost", async () => {
  const row = { kind: "workout" as const, id: "x", change: 1, text: "", link: null, shape: 1 };
  const broken = { ...mockStore(), unreadable: async () => [row] };
  expect(await liveBody(broken, mockExercises()).lostWorkouts(TODAY)).toBe(true);
});

test("weights that only stay the same give no Lighter today", async () => {
  await draw({ workouts: chestTired });
  expect(screen.getByRole("header", { name: "Push is next" })).toBeTruthy();
  expect(button("Lighter today")).toBe(false);
  expect(button("As planned today")).toBe(false);
});

test("with all done as planned, the button says so", async () => {
  await draw({ routines: [PRESSES], marks: [injured] });
  await press("Lighter today");
  for (let i = 0; i < 2; i++) {
    await press("Do as planned");
    await press("Do it anyway");
  }
  await press("Close");
  expect(button("As planned today")).toBe(true);
});
