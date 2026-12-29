import { act, fireEvent, screen } from "@testing-library/react-native";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { poolKcal } from "../src/core/poolCalories";
import type { PoolRoutine } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Swim } from "../src/screens/Swim";
import { partsText } from "../src/screens/useSwim";
import type { BodyServices } from "../src/services/bodyTypes";
import { mockBody } from "../src/services/mockBody";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimServices } from "../src/services/swimsTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { momentOf } from "../src/core/body";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const swimOf = (parts: PoolPart[]): PoolRoutine => ({
  ...{ id: "s1", name: "Evening", folder: null, sport: "swim", place: "team", parts },
});
const now = () => ({ day: momentOf(new Date()).day, at: new Date().toISOString() });
const today = () => now().day;

let store: ReturnType<typeof mockStore>;
let body: BodyServices;
let workout: WorkoutServices;
let swims: SwimServices;

beforeEach(async () => {
  store = mockStore();
  body = mockBody();
  workout = mockWorkout(store, body);
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
});

async function started(parts: PoolPart[]) {
  const routine = swimOf(parts);
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  expect(await swims.start(routine, today(), false)).toEqual({ state: "started" });
  return routine;
}
const draw = async () => {
  drawScreen(Swim, {}, { swims, body, workout });
  await moment();
};
const press = async (name: string | RegExp, at = 0) => {
  fireEvent.press(screen.getAllByRole("button", { name })[at]!);
  await moment();
};
/** Opens a part in Add parts and taps the button that names its amounts. */
const addPart = async (name: string) => {
  await press(new RegExp(`^${name}, `));
  await press(/^Add \d/);
  // Done under the finger takes no second quick tap
  await act(() => new Promise((done) => setTimeout(done, 600)));
};
const has = (text: string | RegExp) => screen.queryAllByText(text).length > 0;
const cards = async () => (await swims.running(today()))!;
const doneRepeats = () => workout.running()!.pool!.done[0]?.repeats ?? 0;
const finish = () => swims.finish({ feel: "ok", hurt: "no", repeat: [] }, today());
const saved = async () => (await store.list<{ exercises: { sets: unknown[] }[] }>("workout"))[0]!;

const box = (set: string) => screen.getByRole("checkbox", { name: `Freestyle, ${set} done` });
/** The amounts of a part that isn't the next one show after a tap on its words. */
const openPart = async (name: string | RegExp, at = 0) => {
  await press(name, at);
};
const tickBox = async (at = 0) => {
  fireEvent.press(screen.getAllByRole("checkbox")[at]!);
  await moment();
};

test("the next part shows its amounts at once, another one after a tap, and no counter", async () => {
  await started([
    part("steady", { repeats: 2, meters: 50 }),
    part("back", { repeats: 3, meters: 50 }),
  ]);
  await draw();
  const rows = () => screen.queryAllByRole("button", { name: "Add set" }).length;
  expect(rows()).toBe(1);
  expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  expect(screen.queryByRole("button", { name: /done$/i })).toBeNull();
  await openPart(/^Backstroke, /);
  expect(rows()).toBe(2);
});

test("the tick does the whole part, and a set removed before it isn't ticked", async () => {
  await started([part("steady", { repeats: 4, meters: 50 })]);
  await draw();
  await press("Options for Freestyle, set 4");
  await press("Remove set");
  await act(() => new Promise((done) => setTimeout(done, 600)));
  await tickBox();
  expect(doneRepeats()).toBe(3);
  expect(has(/ done$/)).toBe(false);
});

test("rows are unticked after the tick of the part, and every quick tap counts", async () => {
  await started([part("steady", { repeats: 4, meters: 50 })]);
  await draw();
  await tickBox();
  await openPart(/^Freestyle, /);
  fireEvent.press(box("set 4"));
  fireEvent.press(box("set 3"));
  await moment();
  expect(doneRepeats()).toBe(2);
  expect(has("2 of 4 done")).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Freestyle done" })).toBePartiallyChecked();
  await press("Add set");
  for (const set of ["set 3", "set 4", "set 5"]) {
    fireEvent.press(box(set));
    await moment();
  }
  expect(doneRepeats()).toBe(5);
});

test("an old swim with 1 of 2 ticked opens unchanged", async () => {
  await started([part("steady", { repeats: 2, meters: 50 })]);
  await swims.tick(0, 1, today());
  await draw();
  expect(doneRepeats()).toBe(1);
  expect(has("1 of 2 done")).toBe(true);
  // One tap does the rest, and the next one takes all out
  await tickBox();
  expect(doneRepeats()).toBe(2);
  await tickBox();
  expect(doneRepeats()).toBe(0);
});

test("who swam 75 m in place of 100 m says so on the row, after its tick", async () => {
  await started([part("steady", { repeats: 2, meters: 100 })]);
  await draw();
  await tickBox();
  await press("Freestyle, set 1, 4 lengths");
  await press("Less");
  expect(has("3 lengths (75 m), 70%; 4 lengths (100 m), 70%")).toBe(true);
  expect(has("175 of 175 m")).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Freestyle done" })).toBeChecked();
});

test("with an injury a ticked row offers no amount above what was ticked", async () => {
  await body.addInjury({ area: "shoulder", side: "left", cleared: null, from: now() });
  await started([part("easy", { repeats: 2, meters: 50 })]);
  await draw();
  await tickBox();
  await press(/ set 1, 2 lengths$/);
  await press("More");
  expect(screen.getByRole("button", { name: / set 1, 2 lengths$/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add set" })).toBeNull();
});

test.each([
  ["fewer", 3, 4],
  ["all", 4, 5],
  ["more", 5, 5],
])("%s repeats than planned are saved, counted and followed", async (_, swum, next) => {
  await store.write([{ kind: "setting", id: "body-weight", value: 80 }]);
  await started([part("steady", { repeats: 4, meters: 50 })]);
  await swims.tick(0, 4, today());
  if (swum !== 4) await swims.tick(0, swum, today());
  // The app is killed, and the new one reads the same store
  workout = mockWorkout(store, body);
  await workout.resume();
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  expect((await cards())[0]!.ticked).toBe(swum);
  await finish();
  const record = (await store.list<WorkoutRecord>("workout"))[0]!;
  expect(record.exercises[0]!.sets.map((set) => set.meters)).toEqual(Array(swum).fill(50));
  expect(record.kcal).toBe(poolKcal([{ ...part("steady"), meters: 50, done: swum }], null, 80));
  const [routine] = await store.list<PoolRoutine>("routine");
  expect(routine!.parts[0]!.repeats).toBe(next);
});

test("an added set survives a new app and is saved", async () => {
  await started([part("steady", { repeats: 1, meters: 50 })]);
  await draw();
  await tickBox();
  await press("Add set");
  fireEvent.press(box("set 2"));
  await moment();
  expect(doneRepeats()).toBe(2);
  workout = mockWorkout(store, body);
  await workout.resume();
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  const [card] = await cards();
  expect(card).toMatchObject({ ticked: 2, of: 2 });
  expect(partsText([card!])).toBe("1 of 1 parts");
  await finish();
  expect((await saved()).exercises[0]!.sets).toHaveLength(2);
});

test("an extra repeat taken back leaves the part as it was, and open", async () => {
  await started([part("steady", { repeats: 2, meters: 50 })]);
  await swims.tick(0, 2, today());
  await swims.tick(0, 3, today());
  await swims.tick(0, 0, today());
  expect((await cards())[0]).toMatchObject({ ticked: 0, of: 2 });
  expect((await cards())[0]!.closed).toBeUndefined();
});

test("an injured shoulder gets no extra repeat", async () => {
  await body.addInjury({ area: "shoulder", side: "left", cleared: null, from: now() });
  await started([part("easy", { repeats: 2, meters: 25 })]);
  await swims.tick(0, 2, today());
  await swims.tick(0, 3, today());
  expect((await cards())[0]).toMatchObject({ ticked: 2, of: 2 });
});

test("an empty pool training is named Pool, and its parts are added, changed and removed", async () => {
  expect(await swims.startEmpty(today())).toEqual({ state: "started" });
  expect(workout.running()).toMatchObject({ routineId: null, session: { name: "Pool" } });
  await draw();
  await press("Add part");
  await addPart("Freestyle");
  await press("Done");
  expect(has("6 × 4 lengths (100 m), 70%")).toBe(true);
  await press("Options for Freestyle, set 6");
  await press("Remove set");
  await press("More rest");
  expect(workout.running()!.pool!.parts[0]).toMatchObject({ restSeconds: 25 });
  expect((await cards())[0]!.rows).toHaveLength(5);
  await act(() => new Promise((done) => setTimeout(done, 600)));
  await press("Remove");
  expect(has("Freestyle removed.")).toBe(true);
  expect(screen.queryByRole("checkbox")).toBeNull();
  await press("Undo");
  expect(screen.getByRole("checkbox", { name: "Freestyle done" })).toBeOnTheScreen();
});

test("an added part goes through the injury of a left shoulder", async () => {
  await body.addInjury({ area: "shoulder", side: "left", cleared: null, from: now() });
  await swims.startEmpty(today());
  await swims.addPart(part("fly"));
  const [card] = await cards();
  expect(card!.now?.part).not.toBe("fly");
  expect(card!.why).toMatch(/shoulder/);
});

test("a training with a water polo part is saved as water polo, and no routine is made", async () => {
  await swims.startEmpty(today());
  await swims.addPart(part("easy"));
  await swims.addPart(part("egg"));
  await swims.tick(1, 6, today());
  await finish();
  expect(await saved()).toMatchObject({ name: "Pool", sport: "polo", routineId: null });
  expect(await store.list("routine")).toEqual([]);
});

test("nothing ticked: the empty training can be discarded", async () => {
  await swims.startEmpty(today());
  await act(() => workout.discard());
  expect(workout.running()).toBeNull();
});

test("a part added to a routine stays out of the routine", async () => {
  const routine = await started([part("steady", { repeats: 2, meters: 50 })]);
  await swims.addPart(part("back"));
  await swims.tick(0, 2, today());
  await swims.tick(1, 4, today());
  await finish();
  const [after] = await store.list<PoolRoutine>("routine");
  expect(after!.parts.map((each) => each.part)).toEqual(routine.parts.map((each) => each.part));
});

test("a part that was ticked by mistake and then removed is gone", async () => {
  await swims.startEmpty(today());
  await swims.addPart(part("egg"));
  await swims.addPart(part("steady", { repeats: 2, meters: 50 }));
  await swims.tick(0, 2, today());
  await swims.tick(0, 0, today());
  await swims.removePart(0);
  await swims.tick(1, 2, today());
  await finish();
  expect((await saved()).exercises).toHaveLength(1);
  expect(await saved()).toMatchObject({ sport: "swim" });
});

test("a pain makes the routine lighter, also after a part was removed", async () => {
  await started([
    part("steady", { repeats: 4, meters: 50 }),
    part("back", { repeats: 4, meters: 50 }),
  ]);
  await swims.removePart(1);
  await swims.tick(0, 4, today());
  await swims.finish({ feel: "ok", hurt: [{ key: null, area: "knee" }], repeat: [] }, today());
  const [after] = await store.list<PoolRoutine>("routine");
  expect(after!.parts.map(({ repeats }) => repeats)).toEqual([2, 2]);
});

test("an injury in the middle holds down the intensity of what is swum after it", async () => {
  await started([part("easy", { repeats: 4, meters: 25, intensity: 100 })]);
  await swims.tick(0, 1, today());
  await body.addInjury({ area: "knee", side: "left", cleared: null, from: now() });
  expect((await cards())[0]!.now).toMatchObject({ part: "easy", intensity: 50 });
  // What was swum before stays as it was
  expect(workout.running()!.pool!.done[0]!.now!.intensity).toBe(100);
  await swims.tick(0, 2, today());
  expect(workout.running()!.pool!.done[0]!.now!.intensity).toBe(50);
});

test("two parts with one name are told apart, and intensity goes on to the rows after", async () => {
  await started([
    part("easy", { repeats: 1, meters: 200 }),
    part("steady", { repeats: 2, meters: 100 }),
  ]);
  await draw();
  expect(
    screen.getByRole("checkbox", { name: "Part 2, Freestyle, 2 × 4 lengths (100 m), 70%, done" }),
  ).toBeTruthy();
  await press("Part 2, Freestyle, 2 × 4 lengths (100 m), 70%");
  // The first part is open too
  await press("Freestyle, set 1, 70 percent");
  await press("More");
  await press("More");
  expect(has("2 × 4 lengths (100 m), 90%")).toBe(true);
  await swims.tick(1, 2, today());
  await finish();
  const { exercises } = (await saved()) as { exercises: { sets: { rpe?: number }[] }[] };
  expect(exercises[1]!.sets.map(({ rpe }) => rpe)).toEqual([9, 9]);
});

test("an injury allows no intensity above its own", async () => {
  await body.addInjury({ area: "knee", side: "left", cleared: null, from: now() });
  await started([part("steady", { repeats: 2, meters: 50, intensity: 90 })]);
  await draw();
  await press("Freestyle, set 1, 50 percent");
  await press("More");
  expect(screen.getByRole("button", { name: "Freestyle, set 1, 50 percent" })).toBeTruthy();
});

test("what is swum by time is in the meters, as an estimate", async () => {
  await started([
    part("steady", { repeats: 2, meters: 100 }),
    part("four", { repeats: 2, seconds: 205 }),
  ]);
  await draw();
  expect(has(/^0 of about \d[\d,]*\d m$/)).toBe(true);
  expect(has("2 × 3:25, 90%")).toBe(true);
});

test("a tap on a part opens its amounts, and the button adds exactly those", async () => {
  await swims.startEmpty(today());
  await draw();
  await press("Add part");
  expect(screen.queryByRole("button", { name: "Add Freestyle" })).toBeNull();
  await press(/^Freestyle, /);
  await press("Less repeats");
  await press("Intensity 90%");
  await press("Add 5 × 4 lengths (100 m)");
  expect(workout.running()!.pool!.parts[0]).toMatchObject({ repeats: 5, intensity: 90 });
  expect(screen.queryByRole("button", { name: /^Add 5/ })).toBeNull();
  expect(has("Added 5 × 4 lengths (100 m), 90%")).toBe(true);
  expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
});

test("two quick taps on Add add one part", async () => {
  await swims.startEmpty(today());
  await draw();
  await press("Add part");
  await press(/^Breaststroke, /);
  await press("Intensity 60%");
  const add = screen.getByRole("button", { name: "Add 4 × 2 lengths (50 m)" });
  act(() => {
    fireEvent.press(add);
    fireEvent.press(add);
  });
  await moment();
  expect(workout.running()!.pool!.parts).toHaveLength(1);
  expect(workout.running()!.pool!.parts[0]).toMatchObject({ part: "breast", intensity: 60 });
});

test("a part with 1 of 2 done is over, and the one after it is the next", async () => {
  await started([
    part("steady", { repeats: 2, meters: 50 }),
    part("back", { repeats: 2, meters: 50 }),
  ]);
  await swims.tick(0, 1, today());
  await draw();
  expect(screen.getByTestId("next-part")).toHaveProp("accessibilityLabel", "Backstroke");
});

test("an empty training says so and shows no meters, also when its last part was removed", async () => {
  await swims.startEmpty(today());
  await draw();
  expect(has("No parts yet.")).toBe(true);
  expect(has("Swum")).toBe(false);
  await press("Add part");
  await addPart("Freestyle");
  await press("Done");
  expect(has("No parts yet.")).toBe(false);
  expect(has("Swum")).toBe(true);
  await press("Remove");
  expect(has("No parts yet.")).toBe(true);
  expect(has("Swum")).toBe(false);
});

test("a training without meters shows none", async () => {
  await started([part("egg")]);
  await draw();
  expect(has("Swum")).toBe(false);
});

test("a part counts once all its repeats are done", async () => {
  await started([part("fly", { repeats: 2 }), part("egg", { repeats: 2 })]);
  await swims.tick(0, 1, today());
  expect(partsText(await cards())).toBe("0 of 2 parts");
  await swims.tick(0, 2, today());
  expect(partsText(await cards())).toBe("1 of 2 parts");
});
