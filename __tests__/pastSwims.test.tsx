/** Finished swims in Workouts: what a person sees and corrects, and what the body makes of them. */
import { fireEvent, screen } from "@testing-library/react-native";
import { dayBefore, momentOf } from "../src/core/body";
import { changeableParts, swimParts } from "../src/core/pastSwims";
import { MUSCLE_NAME } from "../src/catalog/labels";
import type { Muscle } from "../src/catalog/types";
import { PARTS } from "../src/core/poolParts";
import { summaryOf, workedInSwim } from "../src/core/saved";
import { metersSwum } from "../src/core/swimNow";
import type { PoolRoutine } from "../src/core/routineTypes";
import { setsPerMuscle } from "../src/core/volume";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { Progress } from "../src/screens/Progress";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { mockExercises } from "../src/services/mockExercises";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const TODAY = momentOf(new Date()).day;

const sets = (count: number, meters: number | null, seconds: number | null = null): DoneSet[] =>
  Array.from({ length: count }, () => ({
    ...{ kg: 0, reps: null, seconds, meters, warmup: false, setType: null, rir: null, rpe: null },
    ...{ restSeconds: 30, startedAt: `${TODAY}T10:00:00.000Z` },
    completedAt: `${TODAY}T10:01:00.000Z`,
  }));
const part = (key: string, name: string, done: DoneSet[], more: Partial<DoneExercise> = {}) => ({
  ...{ entryId: `entry-${key}`, key, name, supersetGroup: null, pain: null, state: null },
  ...{ program: false, planned: done.length, asked: null, full: null, sets: done },
  ...more,
});
const record = (
  id: string,
  exercises: DoneExercise[],
  more: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  ...{ id, date: TODAY, name: id, sport: "swim", routineId: null, feel: "ok", pain: false },
  ...{ startedAt: `${TODAY}T10:00:00.000Z`, finishedAt: `${TODAY}T10:45:00.000Z`, exercises },
  ...more,
});

/** One part of each kind: by meters, by time, and one that hurt and was not swum. */
const evening = record(
  "Evening",
  [
    part("pool:steady", PARTS.steady.name, sets(4, 50)),
    part("pool:egg:polo", PARTS.egg.name, sets(6, null, 30), { step: null }),
    part("pool:fly", PARTS.fly.name, [], { planned: 4 }),
  ],
  { pain: true },
);
const rows = (...all: WorkoutRecord[]) =>
  all.map((value) => ({ kind: "workout" as const, id: value.id, value }));

test("a correction changes repeats and meters, keeps every part and the pain, and Undo works", async () => {
  const store = mockStore(rows(evening));
  const history = liveHistory(store, mockExercises());
  const parts = swimParts(evening.exercises);
  expect(parts.map(({ part, done, meters }) => [part, done, meters])).toEqual([
    ["steady", 4, 50],
    ["egg", 6, undefined],
  ]);

  // The open part is there with 0 repeats
  const [steady, egg, fly] = changeableParts(evening.exercises);
  const { undo } = await history.changeSwim("Evening", [
    { ...steady!, repeats: 6, done: 6, meters: 25 },
    { ...egg!, repeats: 0, done: 0 },
    fly!,
  ]);
  const changed = (await store.get<WorkoutRecord>("workout", "Evening"))!;
  expect(changed.pain).toBe(true);
  expect(changed.exercises.map((e) => [e.key, e.planned, e.sets.map((s) => s.meters)])).toEqual([
    ["pool:steady", 4, [25, 25, 25, 25, 25, 25]],
    ["pool:egg:polo", 6, []],
    ["pool:fly", 4, []],
  ]);
  expect(changed.exercises[0]!.sets[0]).toMatchObject({ restSeconds: 30, seconds: null });

  await undo();
  expect(await store.get("workout", "Evening")).toEqual(evening);
});

test("a correction leaves the sets of what is not a part as they are", async () => {
  const other = part("swim-easy", "Swim", sets(1, 800));
  const value = record("Mixed", [other, part("pool:steady", PARTS.steady.name, sets(4, 50))]);
  const store = mockStore(rows(value));
  const history = liveHistory(store, mockExercises());
  await history.changeSwim("Mixed", [{ ...swimParts(value.exercises)[0]!, repeats: 2, done: 2 }]);
  const changed = await store.get<WorkoutRecord>("workout", "Mixed");
  expect(changed!.exercises[0]).toEqual(other);
});

test("a correction that would leave nothing is refused", async () => {
  const history = liveHistory(mockStore(rows(evening)), mockExercises());
  const none = changeableParts(evening.exercises).map((p) => ({ ...p, repeats: 0, done: 0 }));
  await expect(history.changeSwim("Evening", none)).rejects.toThrow("delete the workout");
});

test("hard eggbeater repeats leave the quads not rested the next morning", async () => {
  const egg = [part("pool:egg:polo", PARTS.egg.name, sets(6, null, 30), { step: null })];
  const tired = async (feel: "ok" | "hard") => {
    const value = record("polo", egg, {
      ...{ sport: "polo", feel, date: dayBefore(TODAY, 1) },
    });
    const body = liveBody(mockStore(rows(value)), mockExercises());
    return (await body.read(TODAY)).tired.quads;
  };
  expect(await tired("hard")).toEqual({ daysLeft: 1, from: "polo" });
  expect(await tired("ok")).toBeUndefined();
});

test("a swim adds nothing to the weekly sets", async () => {
  const history = liveHistory(mockStore(rows(evening)), mockExercises());
  expect(setsPerMuscle(await history.recentSets(7, TODAY))).toEqual({});
  expect((await history.past(1, TODAY)).numbers).toMatchObject({ workouts: 1, sets: null });
});

async function draw(on: boolean, store = mockStore(rows(evening))) {
  const body = liveBody(store, mockExercises());
  const workout = mockWorkout(store, body);
  drawScreen(
    Progress,
    {},
    {
      ...{ body, workout, swims: mockSwims({ on }, store, body, workout) },
      history: liveHistory(store, mockExercises()),
    },
  );
  await moment();
  return store;
}
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getAllByRole(/button|tab/, { name })[0]!);
  await moment();
};

const bench = part("barbell-bench-press", "Bench press", [
  { ...sets(1, null)[0]!, kg: 60, reps: 8 },
]);
const lift = record("Upper", [bench], { sport: "lift" });
const chart = (title: string) => screen.queryByLabelText(new RegExp(`^${title}: `));

test("Progress has no tab of its own for swims, also with swimming on", async () => {
  await draw(true);
  expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toHaveLength(2);
  expect(screen.queryByRole("tab", { name: "Swim" })).toBeNull();
});

test("Workouts with only swims has the meters of each week and no kg", async () => {
  await draw(true);
  await press("Workouts");
  expect(screen.getByLabelText(/^Meters each week: .* 200 m$/)).toBeTruthy();
  expect(chart("Kg lifted each week")).toBeNull();
});

test("Workouts of a person who only lifts has no meters, also after a carry", async () => {
  const carry = part("farmers-walk", "Farmer's walk", sets(2, 40));
  await draw(false, mockStore(rows(record("Upper", [bench, carry], { sport: "lift" }))));
  await press("Workouts");
  expect(chart("Kg lifted each week")).toBeTruthy();
  expect(chart("Meters each week")).toBeNull();
});

test("a day with a lift and a swim shows both, and both charts", async () => {
  await draw(true, mockStore(rows(evening, lift)));
  await press("Workouts");
  expect(screen.getByLabelText(/^Kg lifted each week: .* 480 kg$/)).toBeTruthy();
  expect(screen.getByLabelText(/^Meters each week: .* 200 m$/)).toBeTruthy();
  await press(/^Workouts of /);
  // The sheet of the day hides the list behind it
  expect(screen.getByRole("button", { name: /^Evening, / })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Upper, / })).toBeTruthy();
});

test("a swim opened in Workouts shows its parts and muscles", async () => {
  await draw(true);
  await press("Workouts");
  await press(/^Evening, /);
  expect(screen.getByText("4 × 50 m, 70%")).toBeTruthy();
  expect(screen.getByText("6 × 30 s, 70%")).toBeTruthy();
  // A part without a tick isn't shown, as with lifting
  expect(screen.queryByText("Not done")).toBeNull();
  expect(screen.queryByText(PARTS.fly.name)).toBeNull();
  expect(screen.getByLabelText(/Quads/i)).toBeTruthy();
  // As on Saved
  expect(screen.getByLabelText(/Helping: /)).toBeTruthy();
});

test("repeats and meters of a swim are changed like sets, with Undo", async () => {
  const store = await draw(true);
  const meters = async () =>
    (await store.get<WorkoutRecord>("workout", "Evening"))!.exercises[0]!.sets.map((s) => s.meters);
  await press("Workouts");
  await press(/^Evening, /);
  await press("Change parts");
  fireEvent.changeText(screen.getByLabelText(`${PARTS.steady.name}, repeats`), "3");
  fireEvent.changeText(screen.getByLabelText(`${PARTS.steady.name}, meters`), "100");
  await press("Save changes");
  expect(await meters()).toEqual([100, 100, 100]);
  // The sheet is still on its way out, so the chart behind it counts as hidden
  const total = () =>
    screen.getByLabelText(/^Meters each week: /, { includeHiddenElements: true }).props
      .accessibilityLabel;
  expect(total()).toMatch(/ 300 m$/);
  await press("Undo");
  expect(await meters()).toEqual([50, 50, 50, 50]);
  expect(total()).toMatch(/ 200 m$/);
});

test("a deleted swim takes back its dot and finish, and Undo brings all of it back", async () => {
  const store = mockStore();
  const routine: PoolRoutine = {
    ...{ id: "s1", name: "Evening", folder: null, sport: "swim", place: "team" },
    parts: [{ ...PARTS.steady.usual, repeats: 4, meters: 50 }],
  };
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  const body = liveBody(store, mockExercises());
  const swims = mockSwims({ on: true, level: 400 }, store, body, mockWorkout(store, body));
  await swims.start(routine, TODAY, false);
  await swims.tick(0, (await swims.running(TODAY))![0]!.of, TODAY);
  await swims.finish({ feel: "ok", hurt: [{ key: null, area: "knee" }], repeat: [] }, TODAY);
  const marks = async () => (await body.read(TODAY)).marks.filter((m) => m.to === null);
  expect(await marks()).not.toEqual([]);
  expect(await store.get("routine", "s1")).not.toEqual(routine);

  await draw(true, store);
  await press("Workouts");
  await press(/^Evening, /);
  await press("Delete workout");
  expect(screen.getByText("Delete this workout?")).toBeTruthy();
  await press("Delete workout");
  expect(await marks()).toEqual([]);
  expect(await store.get("routine", "s1")).toEqual(routine);
  expect(screen.queryByRole("button", { name: /^Workouts of / })).toBeNull();
  expect(chart("Meters each week")).toBeNull();

  await press("Undo");
  expect(screen.getByRole("button", { name: /^Workouts of / })).toBeTruthy();
  expect(chart("Meters each week")).toBeTruthy();
  expect(await marks()).not.toEqual([]);
});

test("a swim has the same main muscles in Workouts as on Saved", async () => {
  const swum = record("Swum", [
    part("pool:steady", PARTS.steady.name, sets(2, 50)),
    part("pool:kick", PARTS.kick.name, sets(4, 25)),
  ]);
  await draw(true, mockStore(rows(swum)));
  await press("Workouts");
  await press(/^Swum, /);
  const said = screen.getByRole("image").props.accessibilityLabel as string;
  const saved = workedInSwim(swimParts(swum.exercises));
  const main = /Main: ([^.]*)/.exec(said)![1]!.toLowerCase().split(", ").sort();
  const expected = Object.entries(saved)
    .filter(([, level]) => level === "main")
    .map(([muscle]) => MUSCLE_NAME[muscle as Muscle].toLowerCase());
  expect(main).toEqual(expected.sort());
});

test("a part that wasn't ticked is not shown, and can be filled in with its intensity", async () => {
  const forgotten = part("pool:back", PARTS.back.name, [], {
    planned: 4,
    dose: { meters: 25, restSeconds: 20, intensity: 60 },
  });
  const value = record("Forgot", [part("pool:steady", PARTS.steady.name, sets(2, 50)), forgotten]);
  const store = await draw(true, mockStore(rows(value)));
  await press("Workouts");
  await press(/^Forgot, /);
  expect(screen.queryByText(PARTS.back.name)).toBeNull();
  expect(screen.queryByText("Not done")).toBeNull();

  await press("Change parts");
  fireEvent.changeText(screen.getByLabelText(`${PARTS.back.name}, repeats`), "3");
  fireEvent.press(screen.getAllByRole("button", { name: "Intensity 90%" })[1]!);
  await press("Save changes");
  const [steady, back] = (await store.get<WorkoutRecord>("workout", "Forgot"))!.exercises;
  expect(steady).toEqual(value.exercises[0]);
  expect(back!.sets.map(({ meters, restSeconds, rpe }) => [meters, restSeconds, rpe])).toEqual(
    Array(3).fill([25, 20, 9]),
  );
});

test("only the intensity of a past part can be changed", async () => {
  const store = await draw(true);
  await press("Workouts");
  await press(/^Evening, /);
  await press("Change parts");
  fireEvent.press(screen.getAllByRole("button", { name: "Intensity 50%" })[0]!);
  await press("Save changes");
  const changed = (await store.get<WorkoutRecord>("workout", "Evening"))!;
  expect(changed.exercises[0]!.sets.map((s) => s.rpe)).toEqual([5, 5, 5, 5]);
  expect(changed.exercises[1]).toEqual(evening.exercises[1]);
});

test("a swim opened in Workouts shows the calories that Saved showed", async () => {
  await draw(true, mockStore(rows({ ...evening, kcal: 180 })));
  await press("Workouts");
  await press(/^Evening, /);
  expect(screen.getByText("About 180 kcal")).toBeTruthy();
});

test("an opened swim has the time and the meters of its row, also a corrected time", async () => {
  const short = { ...evening, finishedAt: `${TODAY}T10:08:00.000Z` };
  await draw(true, mockStore(rows(short)));
  await press("Workouts");
  await press(/^Evening, /);
  expect(screen.getByText(/^8 min, (about )?\d+ m$/)).toBeTruthy();
});

test("a swim that came without a time and meters claims neither, in its row and opened", async () => {
  const bare = record("Bare", [part("pool:egg:polo", PARTS.egg.name, sets(4, null))], {
    finishedAt: `${TODAY}T10:00:00.000Z`,
  });
  await draw(true, mockStore(rows(bare)));
  await press("Workouts");
  await press(/^Bare, \d+ [A-Z][a-z]{2}$/);
  expect(screen.getByRole("button", { name: "Delete workout" })).toBeTruthy();
  expect(screen.queryByText(/\d min|\d m$/)).toBeNull();
});

test("two parts with one name are numbered in Change parts", async () => {
  const two = record("Two", [
    part("pool:easy", PARTS.easy.name, sets(1, 200)),
    part("pool:steady", PARTS.steady.name, sets(2, 50)),
  ]);
  await draw(true, mockStore(rows(two)));
  await press("Workouts");
  await press(/^Two, /);
  await press("Change parts");
  expect(screen.getByLabelText("Freestyle, repeats")).toBeTruthy();
  expect(screen.getByLabelText("Freestyle 2, repeats")).toBeTruthy();
});

test("Saved counts the meters that were swum by time, as Finish does", () => {
  const timed = record("Timed", [part("pool:four", PARTS.four.name, sets(2, null, 240))]);
  const { meters } = metersSwum(swimParts(timed.exercises), 118);
  expect(meters).toBeGreaterThan(0);
  expect(summaryOf(timed, "", 118).big).toEqual({ value: meters, unit: "m swum", isAbout: true });
});
