import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { momentOf, NO_BODY } from "../src/core/body";
import { startState } from "../src/core/programs";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { tick } from "../src/core/running";
import { similar } from "../src/core/similar";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Builder } from "../src/screens/Builder";
import { Finish } from "../src/screens/Finish";
import { Plans } from "../src/screens/Plans";
import { Train } from "../src/screens/Train";
import { Workout } from "../src/screens/Workout";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { livePrograms } from "../src/services/livePrograms";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockExercises } from "../src/services/mockExercises";
import { mockPlan } from "../src/services/mockPlan";
import { mockWorkout } from "../src/services/mockWorkout";
import { READY_PLANS } from "../src/services/planTypes";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const SQUAT = "barbell-back-squat";
const BENCH = "barbell-bench-press";
const squat = byId(SQUAT)!.name;
const bench = byId(BENCH)!.name;
const daysAgo = (days: number) => momentOf(new Date(Date.now() - days * 86_400_000)).day;
const today = () => daysAgo(0);

let store: LocalStore;
let workout: WorkoutServices;

const go = async (name: string | RegExp) => {
  fireEvent.press(screen.queryByRole("tab", { name }) ?? screen.getByRole("button", { name }));
  await moment();
};
const rows = async (kind: "program" | "routine") => store.list<any>(kind);

function done(key: string, kg: number, reps: number, days: number): WorkoutRecord {
  const date = daysAgo(days);
  const sets = [
    {
      ...{ kg, reps, seconds: null, warmup: false, setType: null, meters: null },
      ...{ restSeconds: null, rir: null, rpe: null, startedAt: null },
      completedAt: `${date}T10:30:00.000Z`,
    },
  ];
  return {
    ...{ id: `done ${date} ${key} ${reps}`, date, name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    ...{ feel: "ok", pain: false },
    exercises: [
      {
        ...{ entryId: `e ${date}`, key, name: key, supersetGroup: null, state: null },
        ...{ program: false, planned: 1, asked: null, full: null, pain: null, sets },
      },
    ],
  };
}

async function setUp(workouts: WorkoutRecord[] = []) {
  store = mockStore();
  for (const value of workouts) await store.write([{ kind: "workout", id: value.id, value }]);
}

async function drawPlans(workouts?: WorkoutRecord[]) {
  await setUp(workouts);
  const plan = mockPlan({}, store);
  const routines = liveRoutines(store);
  const history = liveHistory(store, mockExercises());
  await plan.use(
    READY_PLANS.find(({ id }) => id === "linear_5x5")!,
    "2026-12-01",
  );
  drawScreen(
    Train,
    { Plans, Builder: () => <Text>Builder is open</Text> },
    {
      ...{ plan, routines, history },
    },
  );
  await moment();
  return plan;
}
const openPlan = async (name: RegExp) => {
  await go(/^Your plan/);
  await go(name);
  await go("Use this plan");
};

test("GZCLP asks what you lift for five reps, and Back keeps the old plan", async () => {
  const plan = await drawPlans([
    done(SQUAT, 62.5, 5, 7),
    done(SQUAT, 90, 3, 7),
    done(SQUAT, 150, 5, 50),
  ]);
  const before = await plan.read();
  await openPlan(/^GZCLP/);
  expect(screen.getByText("What can you lift 5 times?")).toBeTruthy();
  expect(screen.getByText(/Your starting weights will feel light\./)).toBeTruthy();
  // The best set of five or more, and the empty bar without one
  expect(screen.getByText(/^62\.5/)).toBeTruthy();
  expect(screen.getAllByText(/^20( |$)/)).toHaveLength(3);
  await go("Back");
  expect(await plan.read()).toEqual(before);
  expect(await rows("program")).toEqual([]);
});

test("Use this plan starts every lift, and Train shows the first workout", async () => {
  await drawPlans([done(SQUAT, 100, 5, 7)]);
  await openPlan(/^GZCLP/);
  await go(`More ${bench.toLowerCase()}`);
  await go("Use this plan");
  expect(screen.getByRole("header", { name: "Day 1 is next" })).toBeTruthy();
  const routines = (await rows("routine")).filter((r) => r.name.startsWith("Day"));
  const starts = await rows("program");
  expect(starts).toHaveLength(12);
  const squatStart = await store.get<any>("program", `${routines[0].id}:${SQUAT}`);
  expect(squatStart.start.kg).toBe(85);
});

test("5/3/1 asks each lift once and starts it in both routines", async () => {
  await drawPlans([done(SQUAT, 100, 5, 7)]);
  await openPlan(/^5\/3\/1 for beginners/);
  const more = `More ${squat.toLowerCase()}`;
  expect(screen.getAllByRole("button", { name: more })).toHaveLength(1);
  await go("Use this plan");
  const starts = await rows("program");
  expect(starts).toHaveLength(6);
  const squats = (await rows("routine"))
    .filter((r) => r.exercises.some((e: any) => e.catalogId === SQUAT && e.program))
    .map((r) => r.id);
  expect(squats).toHaveLength(2);
  for (const id of squats) {
    expect(await store.get("program", `${id}:${SQUAT}`)).not.toBeNull();
  }
});

test.each(["62,5", "62.5"])("a best of five typed as %s is 62.5 kg", async (text) => {
  await drawPlans([done(SQUAT, 100, 5, 7)]);
  await openPlan(/^GZCLP/);
  fireEvent.press(screen.getByRole("adjustable", { name: `${squat}, 100 kg` }));
  fireEvent.changeText(screen.getByLabelText(squat), text);
  await go("Use this plan");
  const [day1] = (await rows("routine")).filter((r) => r.name.startsWith("Day"));
  const start = await store.get<any>("program", `${day1.id}:${SQUAT}`);
  expect(start.start).toEqual(startState({ kind: "t1" }, 62.5));
});

test("a failed save changes nothing, and a second try starts all lifts", async () => {
  const plan = await drawPlans();
  const before = await plan.read();
  await openPlan(/^GZCLP/);
  jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk full"));
  await go("Use this plan");
  expect(screen.getByText("The plan couldn’t be saved. Try again.")).toBeTruthy();
  expect(await plan.read()).toEqual(before);
  expect(await rows("program")).toEqual([]);
  await go("Use this plan");
  expect(await rows("program")).toHaveLength(12);
  expect(screen.getByRole("header", { name: "Day 1 is next" })).toBeTruthy();
});

test("a plan with a program isn't used without the best of five", async () => {
  await setUp();
  const gzclp = READY_PLANS.find(({ id }) => id === "gzclp")!;
  await expect(mockPlan({}, store).use(gzclp, today(), {})).rejects.toThrow("best of five");
  expect(await rows("routine")).toEqual([]);
});

test("a lift without a start says where to start its program", async () => {
  await setUp();
  const lift = { ...routineExercise(byId(BENCH)!), program: { kind: "t1" as const } };
  const { why } = await livePrograms(store).target("r1", lift);
  expect(why).toBe(
    "The program hasn’t started. Edit the routine, tap this exercise and then tap Start the program.",
  );
});

const routine = (program: "t1" | "w531" = "t1"): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
  exercises: [{ ...routineExercise(byId(BENCH)!), sets: 5, program: { kind: program } }],
});

function Home() {
  const navigation = useNavigation();
  return (
    <Text accessibilityRole="button" onPress={() => navigation.navigate("Workout" as never)}>
      Open
    </Text>
  );
}

async function train() {
  await setUp();
  await store.write([{ kind: "routine", id: "r1", value: routine() }]);
  await livePrograms(store).start("r1", BENCH, 100);
  const body = liveBody(store, mockExercises());
  workout = mockWorkout(store, body);
  await workout.start(routine(), today(), []);
  drawScreen(Home, { Workout, Finish, Saved: () => <Text>Saved</Text> }, { body, workout });
  await go("Open");
}

test("the set to do as many reps as you can says or more", async () => {
  await train();
  expect(screen.getByLabelText("3 or more reps")).toBeTruthy();
  expect(screen.getAllByLabelText("3 reps")).toHaveLength(4);
  const hint = "On the last set do as many as you can, and stop when you could do one or two more.";
  expect(screen.getByText(hint)).toBeTruthy();
  await act(async () => void (await workout.hurts(BENCH, "shoulder", today())));
  expect(screen.queryByLabelText(/or more/)).toBeNull();
  expect(screen.queryByText(hint)).toBeNull();
});

test("Finish shows the reason of the program and offers no repeat", async () => {
  await train();
  await act(async () => {
    for (const { id } of workout.running()!.session.exercises[0]!.sets) {
      await workout.change((r) => ({
        ...r,
        session: tick(r.session, id, new Date().toISOString()),
      }));
    }
  });
  await go("Finish");
  expect(screen.getByText("You got every rep, so the weight goes up to 87.5 kg.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Repeat today’s sets" })).toBeNull();
});

async function edit(value: Routine, name = bench) {
  await setUp();
  await store.write([{ kind: "routine", id: "r1", value }]);
  const routines = liveRoutines(store);
  const programs = livePrograms(store);
  drawScreen(
    () => {
      const navigation = useNavigation<any>();
      return (
        <Text
          accessibilityRole="button"
          onPress={() => navigation.navigate("Builder", { routineId: "r1" })}
        >
          Open
        </Text>
      );
    },
    { Builder },
    { routines, programs },
  );
  await go("Open");
  await go(new RegExp(`^${name}`));
}

test("editing keeps the program lift and lets you change the rest", async () => {
  await edit(routine("w531"));
  expect(screen.queryByText("Sets")).toBeNull();
  expect(screen.queryByText("Fewest reps")).toBeNull();
  await go("More rest");
  await go("Save");
  const [saved] = await rows("routine");
  expect(saved.exercises[0]).toMatchObject({ program: { kind: "w531" }, sets: 5 });
});

test("a program lift without a start is started from the routine", async () => {
  await edit(routine());
  await go("Start the program");
  await go("Start the program");
  expect((await store.get<any>("program", `r1:${BENCH}`)).start.kg).toBe(20);
  expect(screen.getByText(`${bench} has started its program.`)).toBeTruthy();
  // The sheet doesn't slide out in a test, and hides the list from a screen reader meanwhile
  const hidden = { includeHiddenElements: true };
  const list = within(screen.getByTestId("exercises", hidden));
  expect(list.queryByRole("button", { name: "Start the program", ...hidden })).toBeNull();
});

test("a program lift of your own exercise is started from the routine", async () => {
  const own = {
    id: "own-1",
    name: "Cable thing",
    muscles: null,
    equipment: [],
    metric: "weight" as const,
  };
  const lift = { ...routineExercise(own), program: { kind: "t1" as const } };
  await edit({ ...routine(), exercises: [lift] } as Routine, "Cable thing");
  await go("Start the program");
  await go("Start the program");
  expect((await store.get<any>("program", "r1:own-1")).start.kg).toBe(20);
});

test("a swap says that the program goes, and Undo brings it back with its state", async () => {
  await edit(routine());
  await livePrograms(store).start("r1", BENCH, 100);
  const [lift] = (routine() as Extract<Routine, { sport: "lift" }>).exercises;
  const before = await livePrograms(store).target("r1", lift!);
  await go("Swap");
  await go(new RegExp(`^${similar(BENCH, NO_BODY)[0]!.name}, `));
  expect(screen.getByText(`${bench} swapped and its program removed.`)).toBeTruthy();
  await go("Undo");
  await go("Save");
  const [saved] = await rows("routine");
  expect(saved.exercises[0].program).toEqual({ kind: "t1" });
  expect(await livePrograms(store).target("r1", saved.exercises[0])).toEqual(before);
});

test("the first exercise chosen again after two swaps has its program", async () => {
  await edit(routine());
  await livePrograms(store).start("r1", BENCH, 100);
  const [one, two] = similar(BENCH, NO_BODY);
  await go("Swap");
  await go(new RegExp(`^${one!.name}, `));
  await go("Swap");
  fireEvent.changeText(screen.getByLabelText("Search exercises"), two!.name);
  await go(new RegExp(`^${two!.name}, `));
  await go("Swap");
  fireEvent.changeText(screen.getByLabelText("Search exercises"), bench);
  await go(new RegExp(`^${bench}, `));
  await go("Save");
  const [saved] = await rows("routine");
  expect(saved.exercises[0]).toEqual((routine() as { exercises: unknown[] }).exercises[0]);
});
