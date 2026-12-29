import { byId } from "../src/catalog/types";
import type { Routine } from "../src/core/routineTypes";
import { routineExercise } from "../src/core/routineTypes";
import { addSet, changeSet, tick } from "../src/core/running";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { mockStore } from "../src/services/store/mockStore";
import { takeSetOut } from "../src/services/takeOut";
import type { WorkoutServices } from "../src/services/workoutTypes";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `id-${++mockIds}` }));

const BENCH = "barbell-bench-press";
const START = Date.parse("2026-01-05T10:00:00.000Z");
const dateOf = (day: number) => new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const goTo = (day: number, time: string) =>
  jest.setSystemTime(new Date(`${dateOf(day)}T${time}:00.000Z`));
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };
const base = routineExercise(byId(BENCH)!);

beforeEach(() => void jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] }));
afterEach(() => void jest.useRealTimers());

type Case = {
  sets: number;
  kg: number;
  /** The reps of the sets of the first and the second workout. */
  first: number[];
  second: number[];
  /** The weight of each set of the second workout. */
  kgs: number[];
  /** The place of the set to remove, and whether a new one is done in its place. */
  gone: number;
  again: boolean;
};

const live = (w: WorkoutServices) => w.running()!.session.exercises[0]!;

async function doSet(w: WorkoutServices, place: number, kg: number, reps: number) {
  if (!live(w).sets[place])
    await w.change((r) => ({ ...r, session: addSet(r.session, BENCH, `extra-${++mockIds}`) }));
  const { id } = live(w).sets[place]!;
  await w.change((r) => ({
    ...r,
    session: tick(changeSet(r.session, id, { kg, reps }), id, new Date().toISOString()),
  }));
}

/** The heaviest set that the second workout asked for, and the one of the next time. */
async function nextAfter(c: Case, removes: boolean) {
  const store = mockStore();
  const routine: Routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
    exercises: [{ ...base, sets: c.sets, repsMin: 8, repsMax: 12 }],
  };
  await store.write([{ kind: "routine", id: "r1", value: routine }]);
  const w = liveWorkout(store, liveBody(store, mockExercises()), alarm);
  let asked = 0;
  const workout = async (day: number, reps: number[], kgs: number[]) => {
    goTo(day, "10:00");
    await w.start(routine, dateOf(day), []);
    asked = Math.max(...live(w).sets.map(({ kg }) => kg));
    for (const [i, n] of reps.entries()) await doSet(w, i, kgs[i] ?? c.kg, n);
  };
  const finish = async (day: number) => {
    goTo(day, "11:00");
    await w.finish({ feel: "ok", hurt: "no", repeat: [] }, dateOf(day));
  };
  await workout(0, c.first, []);
  await finish(0);
  await workout(4, c.second, c.kgs);
  if (removes) {
    takeSetOut(w, live(w).entryId, live(w).sets[c.gone]!.id);
    if (c.again) await doSet(w, live(w).sets.length, c.kg, 12);
  }
  await finish(4);
  const { targets } = await w.prepare(routine, dateOf(8), []);
  return { asked, kg: Math.max(...targets[BENCH]!.sets.map(({ kg }) => kg)) };
}

/** The same numbers with each run. */
function random(seed: number) {
  let x = seed;
  return (below: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return Math.floor((x / 2147483648) * below);
  };
}

it("never asks for more weight because a set was removed", async () => {
  const pick = random(7);
  const wrong: string[] = [];
  for (let i = 0; i < 150; i++) {
    const sets = 2 + pick(2);
    const reps = (count: number) => Array.from({ length: count }, () => [6, 10, 12, 12][pick(4)]!);
    const second = reps(sets + pick(2));
    const kgs = second.map(() => [60, 60, 60, 62.5, 57.5][pick(5)]!);
    const c: Case = {
      ...{ sets, kg: 60, first: reps(sets), second, kgs },
      ...{ gone: pick(second.length), again: pick(3) === 0 },
    };
    const [left, without] = [await nextAfter(c, false), await nextAfter(c, true)];
    // What was asked today can stay, also where the missed set would have made it lighter
    if (without.kg > Math.max(left.kg, left.asked, ...kgs.filter((_, at) => at !== c.gone)))
      wrong.push(`${JSON.stringify(c)}: ${left.kg} and ${without.kg}`);
  }
  expect(wrong).toEqual([]);
});
