/** Finishing a swim on screen: one test for each thing that a person does. */
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Button } from "../src/ui/Button";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { momentOf } from "../src/core/body";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import type { PoolRoutine } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import type { LiftingStackParamList } from "../src/navigation";
import { Finish } from "../src/screens/Finish";
import { Saved } from "../src/screens/Saved";
import { Swim } from "../src/screens/Swim";
import type { BodyServices } from "../src/services/bodyTypes";
import { liveBody } from "../src/services/liveBody";
import { mockExercises } from "../src/services/mockExercises";
import { mockHistory } from "../src/services/mockHistory";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimServices } from "../src/services/swimsTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const routine: PoolRoutine = {
  ...{ id: "s1", name: "Evening", folder: null, sport: "swim", place: "team" },
  parts: [
    part("easy", { repeats: 2, meters: 50 }),
    part("steady", { repeats: 4, meters: 50 }),
    part("fly", { repeats: 4, meters: 25 }),
  ],
};

/** Only this moves the clock, so a busy computer can't make two quick taps slow. */
let clock = 0;
beforeEach(() => {
  clock = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => clock);
});
afterEach(() => jest.restoreAllMocks());

let workout: WorkoutServices;
let body: BodyServices;
let swims: SwimServices;
let store: ReturnType<typeof mockStore>;

function Home() {
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  return <Button kind="quiet" label="Open the swim" onPress={() => navigation.navigate("Swim")} />;
}

/** The swim is running and open. `tickAll` ticks every part first. */
async function draw(tickAll = true) {
  store = mockStore();
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  body = liveBody(store, mockExercises());
  workout = mockWorkout(store, body);
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  const today = momentOf(new Date()).day;
  await swims.start(routine, today, false);
  if (tickAll) {
    const cards = (await swims.running(today))!;
    for (const [i, card] of cards.entries()) await swims.tick(i, card.of, today);
  }
  drawScreen(
    Home,
    { Swim, Finish, Saved },
    {
      swims,
      body,
      workout,
      history: {
        ...mockHistory(),
        workout: async (id) => (await log()).find((w) => w.id === id) ?? null,
      },
    },
  );
  await press("Open the swim");
}

const press = async (name: string | RegExp, at = 0) => {
  clock += 500;
  fireEvent.press(screen.getAllByRole("button", { name }).at(at)!);
  await moment();
};
const has = (text: string | RegExp) => screen.queryAllByText(text).length > 0;
const button = (name: string | RegExp) => screen.queryAllByRole("button", { name }).length > 0;
const isOff = (name: string) =>
  screen.getByRole("button", { name }).props.accessibilityState?.disabled === true;
const log = () => store.list<WorkoutRecord>("workout");
const marks = async () =>
  (await body.read(momentOf(new Date()).day)).marks.filter((m) => m.to === null);

test("it hurts in the water is saved at once, and can be taken back", async () => {
  await draw(false);
  await press("It hurts");
  await press("Shoulder");
  expect((await marks()).map((m) => m.kind)).toContain("hurt");
  expect(workout.running()?.pool?.hurt).toMatchObject([{ area: "shoulder" }]);
  // Butterfly loads the shoulder, so it changes at once
  expect(screen.queryByRole("checkbox", { name: "Butterfly done" })).toBeNull();
  await press("Undo");
  expect(await marks()).toEqual([]);
  expect(workout.running()?.pool?.hurt).toEqual([]);
});

test("Finish asks as for a lift and saves the swim with the line on the next one", async () => {
  await draw();
  await press("Finish");
  expect(screen.getByRole("header", { name: "Finish Evening" })).toBeTruthy();
  expect(has("How did it feel?")).toBe(true);
  expect(has("Did something hurt?")).toBe(true);
  expect(has("400")).toBe(true);
  expect(has("m swum")).toBe(true);
  await press("Just right");
  const why = await swims.preview({ feel: "ok", hurt: null, repeat: [] }, momentOf(new Date()).day);
  expect(why).toBeTruthy();
  expect(has(why!)).toBe(true);
  await press("Save workout");
  expect(await log()).toHaveLength(1);
  expect(workout.saved()?.why).toBe(why);
  expect(screen.getByRole("header", { name: "Saved" })).toBeTruthy();
  expect(button("Share picture")).toBe(true);
  expect(has(/kg/)).toBe(false);
  // The picture names what was swum, with its meters and time
  const picture = screen.getByRole("image").props.accessibilityLabel;
  expect(picture).toMatch(/400 m swum, Time \d+ min.*Freestyle/);
});

test("a place chosen at Finish goes into the record and marks the body", async () => {
  await draw();
  await press("Finish");
  expect(button("Shoulder")).toBe(false);
  await press("Did something hurt?");
  await press("Shoulder");
  await press("Save workout");
  expect(await log()).toMatchObject([{ pain: true }]);
  expect((await marks()).length).toBeGreaterThan(0);
});

test("a pain said in the water is not asked again and stays after It is healed", async () => {
  await draw();
  await press("It hurts");
  await press("Shoulder");
  for (const mark of await marks()) {
    await act(() =>
      store.write([{ kind: "mark", id: mark.id, value: { ...mark, to: mark.from } }]),
    );
  }
  await press("Finish");
  expect(isOff("Save workout")).toBe(false);
  await press("Save workout");
  expect(await log()).toMatchObject([{ pain: true }]);
});

test("what was said at Finish is still there after going back", async () => {
  await draw();
  await press("Finish");
  await press("Too hard");
  await press("Back");
  expect(workout.running()?.atFinish?.feel).toBe("hard");
});

test("Finish says that the parts without a tick won't be saved", async () => {
  await draw(false);
  await swims.tick(0, 2, momentOf(new Date()).day);
  await press("Finish");
  expect(has("2 parts aren’t ticked and won’t be saved.")).toBe(true);
});

test("with every part ticked Finish says nothing of open ones", async () => {
  await draw();
  await press("Finish");
  expect(has(/won’t be saved/)).toBe(false);
});

test("with nothing ticked there is no save, and the swim can be discarded", async () => {
  await draw(false);
  await press("Finish");
  expect(has("No parts are ticked yet")).toBe(true);
  expect(button("Save workout")).toBe(false);
  expect(has("Go back and tick the parts you did.")).toBe(true);
  expect(button("Back to Evening")).toBe(true);
  await new Promise((done) => setTimeout(done, 600));
  await press("Discard workout");
  await press("Discard workout", -1);
  expect(workout.running()).toBeNull();
  expect(await log()).toEqual([]);
});

test("two quick taps on Save workout make one swim", async () => {
  await draw();
  await press("Finish");
  const save = screen.getByRole("button", { name: "Save workout" });
  fireEvent.press(save);
  fireEvent.press(save);
  await moment();
  expect(await log()).toHaveLength(1);
});

test("Saved of a swim shows the muscles it worked", async () => {
  await draw();
  await press("Finish");
  await press("Save workout");
  expect(screen.getByRole("image").props.accessibilityLabel).toMatch(/shoulders|back|chest/i);
});

test("a place said in the water reads as said at Finish and is no button", async () => {
  await draw();
  await press("It hurts");
  await press("Shoulder");
  await press("Finish");
  await press("Did something hurt?");
  expect(screen.queryByRole("button", { name: "Shoulder" })).toBeNull();
  expect(has("Shoulder, already said")).toBe(true);
});

test("the time at Finish is the clock's, and the one that is said is saved", async () => {
  await draw();
  clock += 45 * 60_000;
  await press("Finish");
  expect(has("45 min")).toBe(true);
  await press("Less time");
  await press("Less time");
  expect(has("43 min")).toBe(true);
  expect(screen.getAllByText("Time")).toHaveLength(1);
  await press("Save workout");
  const [saved] = await log();
  expect(Date.parse(saved!.finishedAt) - Date.parse(saved!.startedAt)).toBe(43 * 60_000);
});

test("a said time is still there after leaving Finish", async () => {
  await draw();
  clock += 45 * 60_000;
  await press("Finish");
  await press("More time");
  await press("Back");
  await press("Finish");
  expect(has("46 min")).toBe(true);
});
