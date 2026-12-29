import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { BackHandler, Text } from "react-native";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { Saved } from "../src/screens/Saved";
import { liveHistory } from "../src/services/liveHistory";
import { mockExercises } from "../src/services/mockExercises";
import { mockPlan } from "../src/services/mockPlan";
import { mockServices } from "../src/services/mockServices";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockStore } from "../src/services/store/mockStore";
import type { LiftingServices } from "../src/services/types";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const mockWrite = jest.fn();
jest.mock("expo-file-system", () => ({
  Paths: { cache: { uri: "file:///cache" } },
  File: class {
    uri: string;
    constructor(folder: { uri: string }, name: string) {
      this.uri = `${folder.uri}/${name}`;
    }
    write(data: string, options: object) {
      mockWrite(this.uri, data, options);
    }
  },
}));
const mockShare = jest.fn(async (_uri: string, _options?: object) => {});
jest.mock("expo-sharing", () => ({ shareAsync: (u: string, o: object) => mockShare(u, o) }));
const mockDraw = jest.fn((_h: unknown, _o: unknown, done: (png: string) => void) => done("UE5H"));
jest.mock("react-native-svg/lib/commonjs/fabric/NativeSvgViewModule", () => ({
  __esModule: true,
  default: {
    toDataURL: (h: unknown, o: unknown, done: (png: string) => void) => mockDraw(h, o, done),
  },
}));

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.useRealTimers());

const set = (kg: number, reps: number | null, more: Partial<DoneSet> = {}): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, meters: null, setType: null },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: "x" },
  ...more,
});
const done = (key: string, name: string, sets: DoneSet[], more: Partial<DoneExercise> = {}) => ({
  ...{ entryId: key, key, name, supersetGroup: null, pain: null, state: null },
  ...{ program: false, planned: sets.length, asked: null, full: null, sets },
  ...more,
});
const workout = (more: Partial<WorkoutRecord> = {}): WorkoutRecord => ({
  ...{ id: "w1", date: "2026-12-28", name: "Gym A", sport: "lift", routineId: "a" },
  ...{ startedAt: "2026-12-28T10:00:00Z", finishedAt: "2026-12-28T10:48:00Z" },
  ...{ feel: null, pain: false },
  exercises: [
    done("barbell-bench-press", "Bench press", [
      set(100, 5),
      set(100, 5),
      set(40, 9, { warmup: true }),
    ]),
  ],
  ...more,
});

function Away() {
  return <Text>Away</Text>;
}

/** Saved on top of the tabs, as after Finish. */
function Tabs() {
  const navigation = useNavigation<{ navigate: (name: string) => void }>();
  useEffect(() => navigation.navigate("Saved"), [navigation]);
  return <Away />;
}

async function open(record: WorkoutRecord | null, given: Partial<LiftingServices> = {}) {
  const store = mockStore();
  if (record) await store.write([{ kind: "workout", id: record.id, value: record }]);
  const base = mockServices();
  const services: Partial<LiftingServices> = {
    history: liveHistory(store, mockExercises()),
    workout: { ...base.workout, saved: () => ({ sessionId: "w1", targets: {} }) },
    ...given,
  };
  drawScreen(Tabs, { Saved }, services);
  await moment();
}

const picture = () => screen.getByRole("image").props.accessibilityLabel as string;
const press = async (name: string) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};

/** A plan with two routines, where Gym A was just done. */
async function planned() {
  const store = mockStore();
  const routines = liveRoutines(store);
  for (const [id, name] of [
    ["a", "Gym A"],
    ["b", "Gym B"],
  ] as const) {
    await routines.save({ id, name, folder: null, sport: "lift", exercises: [] });
  }
  const plan = mockPlan(
    {
      plan: {
        ...{ start: "2026-12-01", order: ["a", "b"], daysPerWeek: 2 },
        ...{ mode: "in-order" as const, weekday: {} },
      },
    },
    store,
  );
  plan.done = async () => [{ routineId: "a", date: "2026-12-28" }];
  return { plan, routines };
}

test("a lift shows its kg lifted and the next workout", async () => {
  await open(workout(), await planned());
  expect(screen.getByRole("header", { name: "Saved" })).toBeTruthy();
  expect(picture()).toContain("1,000 kg lifted");
  expect(picture()).toContain("Gym A, 28 December");
  expect(picture()).toContain("Time 48 min, Sets 2, Bench press 2 × 100 kg");
  expect(screen.getByText("Gym B is next")).toBeTruthy();
  // The picture has its own plates, and nothing is drawn below it
  expect(screen.queryByTestId(/^gear-/, { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText(/phone|SparkyFitness|server|offline/i)).toBeNull();
});

test("30 kg of help adds nothing to the kg lifted", async () => {
  const help = done("assisted-pull-up", "Assisted pull-up", [set(30, 8), set(35, 8)]);
  await open(workout({ exercises: [...workout().exercises, help] }));
  expect(picture()).toContain("1,000 kg lifted");
  expect(picture()).toContain("Assisted pull-up 2 sets, down to 30 kg of help");
});

test("a set of help without a number is not said as 0 kg", async () => {
  const help = done("assisted-pull-up", "Assisted pull-up", [set(0, 8), set(20, 8)]);
  await open(workout({ exercises: [help] }));
  expect(picture()).toContain("Assisted pull-up 2 sets, down to 20 kg of help");
});

test("two dumbbells count twice, and one dumbbell once", async () => {
  const exercises = [
    done("dumbbell-bench-press", "Dumbbell bench press", [set(20, 10)]),
    done("dumbbell-hip-thrust", "Dumbbell hip thrust", [set(30, 10)]),
  ];
  await open(workout({ exercises }));
  expect(picture()).toContain("700 kg lifted");
});

test("without a weight it shows the sets, and the numbers of each exercise", async () => {
  const exercises = [done("push-up", "Push-up", [set(0, 12), set(0, 8)])];
  await open(workout({ exercises }));
  expect(picture()).toContain("2 sets done");
  expect(picture()).toContain("Push-up 2 sets, up to 12 reps");
  expect(picture()).not.toContain("kg");
});

test("a pain and what has no finished set are not in it", async () => {
  const hurt = done("overhead-press", "Overhead press", [], {
    pain: { after: 0, bar: [{ kg: 40, reps: 8, seconds: null }] },
    state: "hurt",
  });
  await open(workout({ pain: true, exercises: [...workout().exercises, hurt] }));
  expect(picture()).not.toMatch(/overhead|hurt|pain|shoulder/i);
  expect(screen.queryByText(/overhead|hurt|pain|shoulder/i)).toBeNull();
});

test("a swim of 600 m shows 600 m on the same screen, and can be shared", async () => {
  const exercises = [
    done("easy", "Light swim", [set(0, null, { meters: 400 }), set(0, null, { meters: 200 })]),
  ];
  await open(workout({ sport: "swim", name: "Swim", exercises }));
  expect(screen.getByRole("header", { name: "Saved" })).toBeTruthy();
  expect(picture()).toContain("600 m swum");
  expect(picture()).not.toContain("kg");
  await press("Share picture");
  expect(mockShare).toHaveBeenCalledTimes(1);
});

test("Share picture puts the PNG in the cache folder and opens the share sheet", async () => {
  await open(workout());
  await press("Share picture");
  expect(mockWrite).toHaveBeenCalledWith("file:///cache/workout.png", "UE5H", {
    encoding: "base64",
  });
  expect(mockShare).toHaveBeenCalledWith("file:///cache/workout.png", expect.anything());
});

test("two taps on Share picture share once", async () => {
  let end = () => {};
  mockShare.mockImplementationOnce(() => new Promise<void>((done) => (end = done)));
  await open(workout());
  await press("Share picture");
  await press("Share picture");
  expect(mockShare).toHaveBeenCalledTimes(1);
  await act(async () => end());
});

test("a drawing that never comes gives the button back", async () => {
  mockDraw.mockImplementationOnce(() => {});
  await open(workout());
  jest.useFakeTimers();
  fireEvent.press(screen.getByRole("button", { name: "Share picture" }));
  await act(() => jest.advanceTimersByTimeAsync(10_000));
  expect(screen.getByText("The picture couldn’t be shared. Try again.")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Share picture" }));
  await act(() => jest.advanceTimersByTimeAsync(100));
  expect(mockShare).toHaveBeenCalledTimes(1);
});

test("the picture says which muscles were worked", async () => {
  await open(workout());
  expect(picture()).toContain("Main: chest");
});

test("a long workout says how many exercises the picture leaves out, above the plates", async () => {
  const exercises = Array.from({ length: 40 }, (_, i) =>
    done(`own-${i}`, `Own exercise ${i}`, [set(10, 5)]),
  );
  await open(workout({ exercises }));
  const plates = screen.UNSAFE_root.findAll(({ props }) => props.rx === 14);
  const more = screen.UNSAFE_root.findAll(({ props }) => props.children === "and 35 more");
  // The lowest letters reach a few points under the line that the text stands on
  expect(more[0]!.props.y + 10).toBeLessThan(Math.min(...plates.map(({ props }) => props.y)));
});

test("when sharing fails it says what to do", async () => {
  mockShare.mockRejectedValueOnce(new Error("no"));
  await open(workout());
  await press("Share picture");
  expect(screen.getByText("The picture couldn’t be shared. Try again.")).toBeTruthy();
});

test("Done goes back to Train", async () => {
  await open(workout());
  await press("Done");
  expect(screen.getByText("Away")).toBeTruthy();
  expect(screen.queryByRole("header", { name: "Saved" })).toBeNull();
});

test("the back button of the phone goes to Train, not to the finished workout", async () => {
  const listeners: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
    listeners.push(listener);
    return { remove: () => void listeners.splice(listeners.indexOf(listener), 1) };
  });
  function Under() {
    const navigation = useNavigation<{ navigate: (name: string) => void }>();
    useEffect(() => navigation.navigate("Saved"), [navigation]);
    return <Text>Workout under it</Text>;
  }
  function Start() {
    const navigation = useNavigation<{ navigate: (name: string) => void }>();
    useEffect(() => navigation.navigate("Workout"), [navigation]);
    return <Away />;
  }
  drawScreen(
    Start,
    { Workout: Under, Saved },
    {
      workout: { ...mockServices().workout, saved: () => ({ sessionId: "w1", targets: {} }) },
    },
  );
  await moment();
  // The newest one answers first, as on a phone
  await act(async () => void [...listeners].reverse().some((listener) => listener({} as never)));
  await moment();
  expect(screen.getByText("Away")).toBeTruthy();
  expect(screen.queryByText("Workout under it")).toBeNull();
});

test("without a saved workout it goes back to Train", async () => {
  await open(null, { workout: { ...mockServices().workout, saved: () => null } });
  expect(screen.queryByRole("header", { name: "Saved" })).toBeNull();
});

test("a workout that can't be read says Saved, and can be tried again", async () => {
  const history = { ...mockServices().history, workout: jest.fn(async () => null) };
  await open(null, { history });
  expect(screen.getByRole("header", { name: "Saved" })).toBeTruthy();
  expect(screen.getByText("Your workout is saved, but it couldn’t be shown.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Share picture" })).toBeNull();
  await press("Try again");
  expect(history.workout).toHaveBeenCalledTimes(2);
});

test("a plan that can't be read doesn't hold back the summary", async () => {
  const plan = { ...mockServices().plan, read: () => new Promise<never>(() => {}) };
  await open(workout(), { plan });
  expect(picture()).toContain("1,000 kg lifted");
});
