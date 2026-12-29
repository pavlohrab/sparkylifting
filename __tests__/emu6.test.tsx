import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Dimensions, Text } from "react-native";
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import { changeSet, tick } from "../src/core/running";
import { similar } from "../src/core/similar";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";
import { ChangeSets } from "../src/screens/ChangeSets";
import { Workout } from "../src/screens/Workout";
import { liveBody } from "../src/services/liveBody";
import { mockExercises } from "../src/services/mockExercises";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { swapOut } from "../src/services/takeOut";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const CURL = "barbell-curl";
const NAME = byId(BENCH)!.name;
const OTHER = similar(BENCH, { injuries: [], marks: [], trained: {} } as never)[0]!;
const today = () => momentOf(new Date()).day;
const lift = (id: string) => ({ ...routineExercise(byId(id)!), sets: 3, restSeconds: 120 });

let workout: WorkoutServices;
let clock = 0;
beforeEach(() => {
  clock = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => clock);
});
afterEach(() => jest.restoreAllMocks());

function Home() {
  const navigation = useNavigation();
  return (
    <Text accessibilityRole="button" onPress={() => navigation.navigate("Workout" as never)}>
      Open
    </Text>
  );
}

const press = async (name: string | RegExp) => {
  clock += 1000;
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};

async function start(ids: string[], group: number | null = null) {
  const store = mockStore();
  const exercises = mockExercises();
  const body = liveBody(store, exercises);
  workout = mockWorkout(store, body);
  const routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift" as const },
    exercises: ids.map((id) => ({ ...lift(id), supersetGroup: group })),
  };
  await workout.start(routine, today(), []);
  return { body, workout, exercises };
}
async function draw(ids: string[]) {
  drawScreen(Home, { Workout }, await start(ids));
  await press("Open");
}

const live = () => workout.running()!.session.exercises;
const liveOf = (key: string) => live().find((e) => e.key === key)!;
const typeKg = (id: string, kg: number) =>
  workout.change((r) => ({ ...r, session: changeSet(r.session, id, { kg, typed: true }) }));
const tickSet = (id: string) =>
  workout.change((r) => ({ ...r, session: tick(r.session, id, new Date().toISOString()) }));
const swapBench = () => swapOut(workout, liveOf(BENCH).entryId, lift(OTHER.id), today(), false);

describe("Undo of a swap", () => {
  it("brings the exercise back with the typed sets, in its place and superset", async () => {
    await start([BENCH, CURL], 1);
    await typeKg(liveOf(BENCH).sets[1]!.id, 55);
    const before = live();
    const result = await swapBench();
    expect(live().map((e) => e.key)).toEqual([OTHER.id, CURL]);
    result.undo!();
    expect(live()).toEqual(before);
    expect(workout.running()!.day.changes.map((one) => one.key)).not.toContain(OTHER.id);
  });

  it("brings the open sets back next to the ticked ones", async () => {
    await start([BENCH]);
    const [first, second] = liveOf(BENCH).sets;
    await tickSet(first!.id);
    await typeKg(second!.id, 55);
    const before = live();
    const result = await swapBench();
    result.undo!();
    expect(live()).toEqual(before);
  });

  it("keeps what was ticked in the new exercise", async () => {
    await start([BENCH]);
    const before = liveOf(BENCH).sets;
    const result = await swapBench();
    const done = liveOf(OTHER.id).sets[0]!;
    await tickSet(done.id);
    result.undo!();
    expect(liveOf(BENCH).sets).toEqual(before);
    expect(liveOf(OTHER.id).sets.map((set) => set.id)).toEqual([done.id]);
  });

  it("keeps a pain that was told, and the sets stay as light as after it", async () => {
    await start([BENCH]);
    for (const set of liveOf(BENCH).sets) await typeKg(set.id, 60);
    await workout.hurts(BENCH, "shoulder", today());
    const hurt = liveOf(BENCH).sets;
    const result = await swapBench();
    result.undo!();
    expect(liveOf(BENCH).sets).toEqual(hurt);
    expect(workout.running()!.hurt.map((one) => one.key)).toEqual([BENCH]);
  });

  it("gets lighter sets back after a pain that came in between", async () => {
    await start([BENCH]);
    for (const set of liveOf(BENCH).sets) await typeKg(set.id, 60);
    await tickSet(liveOf(BENCH).sets[0]!.id);
    const result = await swapBench();
    await workout.hurts(BENCH, "shoulder", today());
    result.undo!();
    const open = liveOf(BENCH).sets.slice(1);
    expect(open).toHaveLength(2);
    for (const set of open) expect(set.kg).toBeLessThan(60);
  });

  it("puts a weight that was typed after a pain back as it was typed", async () => {
    await start([BENCH]);
    for (const set of liveOf(BENCH).sets) await typeKg(set.id, 60);
    await workout.hurts(BENCH, "shoulder", today());
    await typeKg(liveOf(BENCH).sets[1]!.id, 57.5);
    const before = liveOf(BENCH).sets;
    (await swapBench()).undo!();
    expect(liveOf(BENCH).sets).toEqual(before);
  });

  it("takes the line about the new exercise away with it", async () => {
    await start([BENCH]);
    const result = await swapBench();
    const line = { key: OTHER.id, name: OTHER.name, why: "Lighter today." };
    await workout.change((r) => ({
      ...r,
      day: { ...r.day, changes: [line as (typeof r.day.changes)[number]] },
    }));
    result.undo!();
    expect(workout.running()!.day.changes).toEqual([]);
  });

  it("counts all the sets of the new exercise when it is added later", async () => {
    await start([BENCH]);
    for (const set of liveOf(BENCH).sets.slice(0, 2)) await tickSet(set.id);
    (await swapBench()).undo!();
    await workout.add(lift(OTHER.id), today(), false);
    expect(liveOf(OTHER.id).sets).toHaveLength(3);
    expect(workout.running()!.planned[OTHER.id]).toBe(3);
  });

  it("is in the toast after a swap on the screen", async () => {
    await draw([BENCH]);
    const before = live();
    await press(`Options for ${NAME}`);
    await press("Swap");
    await press(new RegExp(`^${OTHER.name.replace(/[()]/g, "\\$&")}(,|$)`));
    expect(screen.getByText("Swapped for today.")).toBeOnTheScreen();
    await press("Undo");
    expect(live()).toEqual(before);
  });
});

it("says the hint of the first time only under the first exercise", async () => {
  await draw([BENCH, PRESS]);
  expect(screen.getAllByRole("button", { name: /^This is your first time/ })).toHaveLength(1);
});

it("shows the time and the buttons of the rest, without words, when large text is narrow", async () => {
  const window = Dimensions.get("window");
  act(() => Dimensions.set({ window: { width: 320, height: 640, scale: 2, fontScale: 2 } }));
  await draw([BENCH]);
  await act(() => tickSet(liveOf(BENCH).sets[0]!.id));
  expect(screen.getByText("2:00")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Skip rest" })).toBeOnTheScreen();
  expect(screen.queryByText(/^Rest, then/)).toBeNull();
  act(() => Dimensions.set({ window }));
});

it("opens a number keyboard for the sets of a past workout", () => {
  const set = { kg: 20, reps: 10, seconds: null, warmup: false } as DoneExercise["sets"][number];
  const exercise = (entryId: string, name: string, sets: DoneExercise["sets"]) =>
    ({ entryId, key: BENCH, name, sets }) as DoneExercise;
  const record = {
    exercises: [
      exercise("a", "Bench", [set]),
      exercise("b", "Plank", [{ ...set, kg: 0, reps: null, seconds: 30 }]),
    ],
  } as WorkoutRecord;
  drawScreen(() => <ChangeSets workout={record} edits={{}} onEdit={() => {}} />);
  const keyboard = (label: string) => screen.getByLabelText(label).props.keyboardType;
  expect(keyboard("Bench, set 1, kg")).toBe("decimal-pad");
  expect(keyboard("Bench, set 1, reps")).toBe("number-pad");
  expect(keyboard("Plank, set 1, seconds")).toBe("number-pad");
});
