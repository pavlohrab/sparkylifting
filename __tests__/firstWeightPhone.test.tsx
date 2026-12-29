/** What the run on the emulator found around the first weights. */
import { act, fireEvent, renderHook, screen } from "@testing-library/react-native";
import { byId } from "../src/catalog/types";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import type { LiveExercise } from "../src/core/running";
import type { TargetView } from "../src/core/targetTypes";
import { FinishNext } from "../src/screens/FinishNext";
import { usePad } from "../src/screens/useSetPad";
import { Workout } from "../src/screens/Workout";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { Running } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useIsFocused: () => true,
}));

const BENCH = "barbell-bench-press";

afterEach(() => jest.restoreAllMocks());

it("scrolls to the field once more after the new layout is drawn", () => {
  const frames: FrameRequestCallback[] = [];
  jest.spyOn(global, "requestAnimationFrame").mockImplementation((frame) => frames.push(frame));
  const scrollTo = jest.fn();
  let y = 500;
  const { result } = renderHook(() => usePad<string>((id) => id));
  result.current.content.current = {} as never;
  result.current.list.ref.current = { scrollTo } as never;
  result.current.row.current = {
    measureLayout: (_: unknown, done: (...at: number[]) => void) => done(0, y, 0, 50),
  } as never;
  result.current.list.onLayout({ nativeEvent: { layout: { height: 250 } } });
  y = 700;
  act(() => frames.forEach((frame) => frame(0)));
  expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ y: 600 }));
});

it("closes the message when the menu of an exercise opens", async () => {
  const routine: Routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
    exercises: [routineExercise(byId(BENCH)!)],
  };
  const store = mockStore();
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  const workout = mockWorkout(store, mockBody());
  await workout.start(routine, "2026-03-02", []);
  drawScreen(Workout, {}, { workout });
  await moment();
  let now = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => now);
  const press = async (name: string) => {
    // Each tap comes a while after the one before, so none counts as a second one
    now += 5000;
    fireEvent.press(screen.getByRole("button", { name }));
    await moment();
  };
  const name = byId(BENCH)!.name;
  await press(`Options for ${name}, set 1`);
  await press("Remove set");
  expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  await press(`Options for ${name}`);
  expect(screen.queryByRole("button", { name: "Undo", includeHiddenElements: true })).toBeNull();
});

it.each([
  ["no set of it was done", 0, false],
  ["a set of it was done", 1, true],
])("says why it is lighter next time only when %#: %s", (_, done, isSaid) => {
  const set = { id: "s1", kg: 0, reps: 8, seconds: null, warmup: false };
  const live = { sets: [{ ...set, completedAt: done ? "2026-03-02T10:00:00Z" : null }] };
  const next = {
    sets: [{ kg: 0, reps: 6, seconds: null }],
    why: "Do fewer reps next time, because it hurt.",
    ...{ from: "pain", pains: 1 },
  } as TargetView;
  drawScreen(() => (
    <FinishNext
      running={{ hurt: [{ key: BENCH }] } as unknown as Running}
      exercise={{ key: BENCH, name: "Bench", live: live as unknown as LiveExercise }}
      next={next}
      repeats={false}
      onRepeat={undefined}
    />
  ));
  expect(screen.queryByText(next.why) !== null).toBe(isSaid);
});
