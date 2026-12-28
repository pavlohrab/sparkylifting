import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import type { InjuryArea, Mark } from "../src/core/body";
import { liftDays, painCap, painsInRow } from "../src/core/painCap";
import { wasTooHard } from "../src/core/history";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import type { LiveSet } from "../src/core/running";
import { newestSnapshot } from "../src/core/snapshot";
import type { FinishSnapshot } from "../src/core/snapshot";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Hold } from "../src/core/targets";
import type { Running, WorkoutServices } from "../src/services/workoutTypes";
import { pushWorkouts } from "../src/sync/workouts";
import { allowMadeUpIds, fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

allowMadeUpIds();

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const SHOULDER: Muscle[] = ["front-delts", "side-delts", "rear-delts", "rotator-cuff"];
const START = Date.parse("2026-01-05T10:00:00.000Z");

function lift(id: string): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return routineExercise(found);
}
const ROUTINE: Routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
  exercises: [lift(BENCH), lift(PRESS)],
};

const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const goTo = (day: number, time = "10:00") =>
  jest.setSystemTime(new Date(`${dateOf(day)}T${time}:00.000Z`));
const moment = (day: number, time = "10:00") => ({
  day: dateOf(day),
  at: `${dateOf(day)}T${time}:00.000Z`,
});

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = { set: async () => {}, exact: async () => true, openExactSettings: async () => {} };

const fresh = async () => {
  db = createRawTestDb();
  store = await openStore(db);
  await store.write([{ kind: "routine", id: "r1", value: ROUTINE }]);
};
beforeEach(async () => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] });
  await fresh();
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

const body = (s = store) => liveBody(s, mockExercises());
const service = (s = store) => liveWorkout(s, body(s), alarm);

type Step = Partial<FinishAnswers> & {
  kg?: number;
  reps?: number;
  during?: (workouts: WorkoutServices) => Promise<unknown>;
  routine?: Routine;
  /** All sets are warm-up sets. */
  warmup?: boolean;
};

/** A workout with all sets ticked, with `kg` and `reps` when they are given. */
async function start(day: number, step: Step = {}, workouts = service()) {
  const { kg, reps, during, routine = ROUTINE, warmup } = step;
  goTo(day);
  expect(await workouts.start(routine, dateOf(day), [])).toEqual({ state: "started" });
  await during?.(workouts);
  const completedAt = new Date().toISOString();
  const done = (set: LiveSet) => ({
    ...set,
    ...(kg !== undefined && { kg }),
    ...(reps !== undefined && { reps }),
    ...(warmup && { warmup }),
    completedAt,
  });
  await workouts.change((r: Running) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((live) => ({ ...live, sets: live.sets.map(done) })),
    },
  }));
  goTo(day, "11:00");
  return workouts;
}

async function train(day: number, step: Step = {}): Promise<string> {
  const workouts = await start(day, step);
  const { feel = "ok", hurt = "no", repeat = [] } = step;
  return (await workouts.finish({ feel, hurt, repeat }, dateOf(day))).sessionId;
}

const hurtIn = (area: InjuryArea): Step => ({ hurt: [{ key: BENCH, area }] });

const choose = (day: number, routineId: string) =>
  store.write([{ kind: "setting", id: "choice-today", value: { date: dateOf(day), routineId } }]);
const choice = () => store.get("setting", "choice-today");
const holds = async () => ({
  bench: await store.get("hold", BENCH),
  press: await store.get("hold", PRESS),
});
const openMarks = async () =>
  (await store.list<Mark>("mark"))
    .filter(({ to }) => to === null)
    .map((m) => `${m.kind} ${m.muscle}`);
const log = () => store.list<WorkoutRecord>("workout");
const ids = async () => (await log()).map(({ id }) => id).sort();
const snapshotOf = (id: string) => store.get<FinishSnapshot>("snapshot", id);

/** Everything that a finish and a remove can change. */
const everything = async () => ({
  workouts: await log(),
  holds: await holds(),
  marks: await store.list<Mark>("mark"),
  choice: await choice(),
  routine: await store.get("routine", "r1"),
  snapshots: await store.list("snapshot"),
});

const hardDays = async () => liftDays(await log(), BENCH).filter(wasTooHard).length;

describe("newestSnapshot", () => {
  const at = (sessionId: string, finishedAt: string) =>
    ({ sessionId, finishedAt }) as FinishSnapshot;

  it("is the one that finished last, however the time is written", () => {
    const early = at("b", "2026-01-05T11:00:00.000Z");
    const late = at("a", "2026-01-05T13:30:00+02:00");
    expect(newestSnapshot([late, early])).toBe(late);
    expect(newestSnapshot([early, late])).toBe(late);
    expect(newestSnapshot([])).toBeNull();
  });
});

describe("finish writes a snapshot", () => {
  it("has everything as it was before, also when the app stops right after the write", async () => {
    await train(0, { repeat: [BENCH] });
    const before = await holds();
    await choose(3, "r1");
    const workouts = await start(3, hurtIn("shoulder"));
    const { id } = workouts.running()!.session;
    const stops: LocalStore = {
      ...store,
      write: async (changes, links) => {
        const done = await store.write(changes, links);
        return changes.some((c) => c.kind === "workout") ? new Promise<boolean>(() => {}) : done;
      },
    };
    const again = service(stops);
    await again.resume();
    void again.finish(
      { feel: "ok", hurt: [{ key: BENCH, area: "shoulder" }], repeat: [] },
      dateOf(3),
    );
    for (let i = 0; i < 100; i++) await new Promise((done) => setImmediate(done));

    expect(await store.get("running", "current")).toBeNull();
    const snapshot = (await snapshotOf(id))!;
    expect(snapshot.holds![BENCH]).toEqual(before.bench);
    expect(snapshot.holds![PRESS]).toBeUndefined();
    expect(snapshot.choice).toEqual({ date: dateOf(3), routineId: "r1" });
    expect(snapshot.parts).toBeNull();
    expect(snapshot.marks.opened).toHaveLength(SHOULDER.length);
    expect(snapshot.marks.closed).toEqual([]);
    expect(snapshot.finishedAt).toBe(moment(3, "11:00").at);
  });
});

describe("remove", () => {
  it("takes the newest workout back, and Undo brings all of it back", async () => {
    await train(0, { repeat: [BENCH], reps: 8 });
    await body().mark(["rotator-cuff"], "sore", moment(2));
    await choose(3, "r1");
    const before = await everything();
    const id = await train(3, { ...hurtIn("shoulder"), feel: "hard", reps: 5 });
    await choose(4, "r2");
    const after = await everything();
    expect(await openMarks()).toContain("hurt front-delts");
    const snapshot = await snapshotOf(id);

    const { undo } = await service().remove(id);
    const removed = await everything();
    expect(removed.workouts).toEqual(before.workouts);
    expect(removed.holds).toEqual(before.holds);
    expect(removed.choice).toEqual(before.choice);
    expect(await openMarks()).toEqual(["sore rotator-cuff"]);
    expect(await store.row("workout", id)).toMatchObject({ deleted: true, value: null });
    expect(await snapshotOf(id)).toBeNull();
    expect(painsInRow(liftDays(await log(), BENCH), dateOf(4))).toBe(0);
    // What the week draws its dots from
    const days = await body().trainingDays(dateOf(3), 7);
    expect(days.map(({ date }) => date)).toEqual([dateOf(0)]);

    await undo();
    await undo();
    expect(await everything()).toEqual(after);
    expect(await snapshotOf(id)).toEqual(snapshot);
    expect(await ids()).toHaveLength(2);
    expect((await store.row("workout", id))!.deleted).toBe(false);
  });

  it("takes its too hard out of the count, and Undo puts it back", async () => {
    await train(0);
    const id = await train(3, { feel: "hard" });
    expect(await hardDays()).toBe(1);
    const { undo } = await service().remove(id);
    expect(await hardDays()).toBe(0);
    await undo();
    expect(await hardDays()).toBe(1);
  });

  it("gives the same Undo to a second tap", async () => {
    const id = await train(0);
    const workouts = service();
    const [first, second] = await Promise.all([workouts.remove(id), workouts.remove(id)]);
    expect(await ids()).toEqual([]);
    await second.undo();
    expect(await ids()).toEqual([id]);
    await first.undo();
    expect(await ids()).toEqual([id]);
  });

  it("is no longer the saved one", async () => {
    const workouts = await start(0);
    const { sessionId } = await workouts.finish({ feel: "ok", hurt: "no", repeat: [] }, dateOf(0));
    await workouts.remove(sessionId);
    expect(workouts.saved()).toBeNull();
  });

  it("changes no hold, mark or choice for an older workout, only what is calculated", async () => {
    await choose(0, "r1");
    const older = await train(0, { ...hurtIn("shoulder"), feel: "hard", repeat: [PRESS] });
    await train(3, { repeat: [PRESS] });
    const before = await everything();
    const cap = async () => painCap(liftDays(await log(), BENCH), lift(BENCH), dateOf(4));
    expect(await cap()).not.toBeNull();

    const { undo } = await service().remove(older);
    const removed = await everything();
    expect({ ...removed, workouts: null, snapshots: null }).toEqual({
      ...{ ...before, workouts: null, snapshots: null },
    });
    expect(removed.workouts).toHaveLength(1);
    expect(await cap()).toBeNull();

    await undo();
    expect(await everything()).toEqual(before);
  });

  it("does not bring back the repeated weight of an older deleted workout later", async () => {
    await train(0, { kg: 40, repeat: [BENCH] });
    const original = (await holds()).bench;
    const typo = await train(3, { kg: 200, repeat: [BENCH] });
    const last = await train(6);
    const workouts = service();
    await workouts.remove(typo);
    await workouts.remove(last);
    expect((await holds()).bench).toEqual(original);
  });

  it("leaves the pain of an earlier day, which Train asks about, and Undo does too", async () => {
    await body().mark(["front-delts"], "sore", moment(0));
    const id = await train(0, hurtIn("shoulder"));
    const marks = await store.list<Mark>("mark");
    goTo(1, "08:00");
    const { undo } = await service().remove(id);
    expect(await ids()).toEqual([]);
    expect(await store.list<Mark>("mark")).toEqual(marks);
    await undo();
    expect(await store.list<Mark>("mark")).toEqual(marks);
    expect(await ids()).toEqual([id]);
  });

  it("keeps a mark that a pain in the running workout says too", async () => {
    const id = await train(0, hurtIn("shoulder"));
    const workouts = service();
    await workouts.start(ROUTINE, dateOf(0), []);
    await workouts.hurts(BENCH, "shoulder", dateOf(0));
    await workouts.remove(id);
    expect(await openMarks()).toHaveLength(SHOULDER.length);
  });

  it("keeps a mark that a later thrown away workout hurt again", async () => {
    const id = await train(0, hurtIn("shoulder"));
    goTo(0, "15:00");
    const workouts = service();
    await workouts.start(ROUTINE, dateOf(0), []);
    await workouts.hurts(BENCH, "shoulder", dateOf(0));
    await workouts.discard();
    await workouts.remove(id);
    expect(await openMarks()).toHaveLength(SHOULDER.length);
  });

  it("leaves a mark that was closed since, and does not open what is open again", async () => {
    await body().mark(["front-delts"], "sore", moment(0));
    const id = await train(0, hurtIn("shoulder"));
    await body().unmark(["rotator-cuff"], moment(1));
    await body().unmark(["front-delts"], moment(1));
    await body().mark(["front-delts"], "sore", moment(1));
    const closed = (await store.list<Mark>("mark")).filter(({ to }) => to?.day === dateOf(1));
    await service().remove(id);
    expect(await openMarks()).toEqual(["sore front-delts"]);
    expect(await store.list<Mark>("mark")).toEqual(expect.arrayContaining(closed));
  });

  it("deletes only the record of an imported workout", async () => {
    await train(0, { repeat: [BENCH] });
    const [mine] = await log();
    const imported = { ...mine!, id: "imported" };
    await store.write([{ kind: "workout", id: "imported", value: imported }]);
    const before = await everything();
    const { undo } = await service().remove("imported");
    expect(await everything()).toEqual({ ...before, workouts: [mine] });
    await undo();
    expect(await everything()).toEqual(before);
  });

  it("puts the parts of a changed pool routine back", async () => {
    const parts = (repeats: number) => [{ part: "easy", repeats, meters: 50 }];
    const pool = { id: "s1", name: "Swim", folder: null, sport: "swim", parts: parts(8) };
    await store.write([
      { kind: "routine", id: "s1", value: pool },
      {
        kind: "workout",
        id: "w1",
        value: {
          ...{ id: "w1", date: dateOf(0), name: "Swim", sport: "swim", routineId: "s1" },
          ...{ startedAt: moment(0).at, finishedAt: moment(0, "11:00").at },
          ...{ feel: null, pain: false, exercises: [] },
        },
      },
      {
        kind: "snapshot",
        id: "w1",
        value: {
          ...{ sessionId: "w1", finishedAt: moment(0, "11:00").at, holds: {} },
          ...{ marks: { opened: [], closed: [] }, choice: null },
          parts: { routineId: "s1", parts: parts(4), left: parts(8) },
        },
      },
    ]);
    const { undo } = await service().remove("w1");
    expect(await store.get("routine", "s1")).toEqual({ ...pool, parts: parts(4) });
    await undo();
    expect(await store.get("routine", "s1")).toEqual(pool);
  });

  it("does not let a late Undo put a repeat over what a newer workout left", async () => {
    await train(0);
    const id = await train(1, { kg: 60, repeat: [BENCH] });
    const { undo } = await service().remove(id);
    await train(2, { kg: 40, feel: "hard" });
    await undo();
    expect((await holds()).bench).toBeNull();
    expect(await ids()).toHaveLength(3);
  });

  it("keeps what was changed between remove and Undo", async () => {
    const id = await train(0, { repeat: [BENCH] });
    const { undo } = await service().remove(id);
    const second = await train(1, { repeat: [BENCH], reps: 6 });
    const newer = (await holds()).bench;
    await undo();
    expect((await holds()).bench).toEqual(newer);
    expect(await ids()).toEqual([id, second].sort());
  });

  it("is sent as one workout after finish, remove and Undo", async () => {
    await store.write(
      [],
      [BENCH, PRESS].map((key, index) => ({
        account: "ann",
        kind: "own-exercise" as const,
        id: key,
        link: {
          serverId: `10000000-0000-4000-8000-00000000000${index + 1}`,
          ...{ state: "linked" as const, sentChange: 0, revision: null, original: {} },
        },
      })),
    );
    const server = fakeServer();
    const push = () => pushWorkouts(store, server, "ann");
    const id = await train(0);
    await push();
    expect(server.data.workouts).toHaveLength(1);
    const { undo } = await service().remove(id);
    await push();
    expect(server.data.workouts).toHaveLength(0);
    await undo();
    await push();
    await push();
    expect(server.data.workouts).toHaveLength(1);
  });
});

const PRESS_ONLY: Routine = { ...ROUTINE, id: "r2", exercises: [lift(PRESS)] } as Routine;

describe("remove and what to repeat", () => {
  const bench = () => store.get<Hold>("hold", BENCH);
  /** 40 kg to repeat, then 200 kg typed by mistake. */
  async function typo() {
    await train(0, { kg: 40, repeat: [BENCH] });
    const original = await bench();
    const id = await train(3, { kg: 200, repeat: [BENCH] });
    return { original, mistake: await bench(), id };
  }

  it("takes it back when no later workout did the exercise, and Undo brings it back", async () => {
    const { original, mistake, id } = await typo();
    await train(5, { routine: PRESS_ONLY });
    const before = await everything();
    const { undo } = await service().remove(id);
    expect(await bench()).toEqual(original);
    await undo();
    expect(await bench()).toEqual(mistake);
    expect(await everything()).toEqual(before);
  });

  it("keeps it when a later workout did the exercise", async () => {
    const { original, id } = await typo();
    const later = await train(5, { kg: 50, repeat: [BENCH] });
    const newer = await bench();
    const before = await everything();
    const { undo } = await service().remove(id);
    expect(await bench()).toEqual(newer);
    await undo();
    expect(await everything()).toEqual(before);
    await service().remove(id);
    await service().remove(later);
    expect(await bench()).toEqual(original);
  });

  it("does not count a later workout with only warm-up sets", async () => {
    const { original, mistake, id } = await typo();
    await train(5, { warmup: true });
    const { undo } = await service().remove(id);
    expect(await bench()).toEqual(original);
    await undo();
    expect(await bench()).toEqual(mistake);
  });

  it("does not count a later workout where the exercise follows a program", async () => {
    const { original, mistake, id } = await typo();
    const inProgram = {
      ...ROUTINE,
      id: "r4",
      exercises: [{ ...lift(BENCH), program: { kind: "t3" } }],
    };
    await train(5, { routine: inProgram as Routine });
    const { undo } = await service().remove(id);
    expect(await bench()).toEqual(original);
    await undo();
    expect(await bench()).toEqual(mistake);
  });

  it("brings nothing over a later workout that left nothing to repeat", async () => {
    await train(0);
    const id = await train(3, { kg: 200, repeat: [BENCH] });
    const { undo } = await service().remove(id);
    await train(5);
    await undo();
    expect(await bench()).toBeNull();
  });

  const ORDERS = [
    [0, 1],
    [1, 0],
  ] as const;
  for (const removes of ORDERS) {
    for (const undoes of ORDERS) {
      it(`deletes two older ones in the order ${removes}, with Undo in the order ${undoes}`, async () => {
        await train(0, { kg: 40, repeat: [BENCH] });
        const original = await bench();
        const older = [
          await train(2, { kg: 100, repeat: [BENCH] }),
          await train(4, { kg: 200, repeat: [BENCH] }),
        ];
        const left = await bench();
        await train(6, { routine: PRESS_ONLY });
        const before = await everything();

        const undos: (() => Promise<void>)[] = [];
        for (const i of removes) undos[i] = (await service().remove(older[i]!)).undo;
        expect(await bench()).toEqual(original);

        await undos[undoes[0]]!();
        // The one that is back is the newest with this exercise
        const kg = undoes[0] === 0 ? 100 : 200;
        expect((await bench())?.sets[0]).toMatchObject({ kg });
        await undos[undoes[1]]!();
        expect(await bench()).toEqual(left);
        expect(await everything()).toEqual(before);

        // What each one hands on is right again too
        await service().remove(older[1]!);
        expect((await bench())?.sets[0]).toMatchObject({ kg: 100 });
      });
    }
  }

  it("deletes a workout whose snapshot has null for its holds", async () => {
    const id = await train(0, { repeat: [BENCH] });
    const left = await bench();
    const snapshot = await snapshotOf(id);
    await store.write([{ kind: "snapshot", id, value: { ...snapshot, holds: null } }]);
    const { undo } = await service().remove(id);
    expect(await ids()).toEqual([]);
    expect(await snapshotOf(id)).toBeNull();
    expect(await bench()).toEqual(left);
    await undo();
    expect(await ids()).toEqual([id]);
    expect(await snapshotOf(id)).toEqual({ ...snapshot, holds: null });
  });
});

/** A small random number generator, so that a failure can be run again. */
function seeded(seed: number) {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  return {
    below: (n: number) => Math.floor(next() * n),
    pick: <T>(list: T[]) => list[Math.floor(next() * list.length)]!,
  };
}

/** No target is heavier than the pains that are still in the log allow. */
async function checkPains(day: number, where: string) {
  goTo(day, "12:00");
  const { targets } = await service().prepare(ROUTINE, dateOf(day), [BENCH, PRESS]);
  const all = [...(await log()), ...(await store.list<WorkoutRecord>("lost-pain"))];
  let checked = 0;
  for (const e of ROUTINE.sport === "lift" ? ROUTINE.exercises : []) {
    const cap = painCap(liftDays(all, e.catalogId!), e, dateOf(day));
    if (cap?.unit !== "kg") continue;
    checked += 1;
    for (const { kg } of targets[e.catalogId!]!.sets) {
      expect({ where, kg: Math.min(kg, cap.most) }).toEqual({ where, kg });
    }
  }
  return checked;
}

it("never gives more than the pains in the log allow, after random workouts, removes and Undos", async () => {
  let removed = 0;
  let capped = 0;
  for (let seed = 1; seed <= 25; seed++) {
    db.close();
    await fresh();
    const random = seeded(seed);
    let undos: (() => Promise<void>)[] = [];
    let day = 0;
    for (let step = 0; step < 14; step++) {
      const what = random.below(5);
      const all = await ids();
      if (what === 3 && all.length > 0) {
        const id = random.pick(all);
        const before = await everything();
        const { undo } = await service().remove(id);
        await undo();
        // Undo right away gives back every value
        expect(await everything()).toEqual(before);
        undos.push((await service().remove(id)).undo);
        removed += 1;
      } else if (what === 4 && undos.length > 0) {
        const [undo] = undos.splice(random.below(undos.length), 1);
        await undo!();
      } else {
        day += random.below(4) + 1;
        await train(day, {
          kg: random.pick([20, 30, 40, 50, 60]),
          reps: random.pick([5, 8, 12]),
          feel: random.pick(["easy", "ok", "hard"]),
          hurt:
            random.below(3) === 0 ? [{ key: random.pick([BENCH, PRESS]), area: "shoulder" }] : "no",
          repeat: random.pick([[], [BENCH], [BENCH, PRESS]]),
        });
      }
      capped += await checkPains(day + 1, `seed ${seed}, step ${step}`);
    }
  }
  expect(removed).toBeGreaterThan(30);
  expect(capped).toBeGreaterThan(50);
}, 60_000);

it("has the holds as if the deleted workouts were never finished", async () => {
  const BENCH_ONLY = { ...ROUTINE, id: "r3", exercises: [lift(BENCH)] } as Routine;
  let checked = 0;
  for (let seed = 1; seed <= 30; seed++) {
    db.close();
    await fresh();
    const random = seeded(seed);
    /** What each finish decided, in the order of the finishes. */
    const finishes: { id: string; left: Record<string, unknown> }[] = [];
    const gone = new Map<string, () => Promise<void>>();
    let day = 0;
    for (let step = 0; step < 16; step++) {
      const what = random.below(7);
      const all = await ids();
      if (what <= 1 && all.length > 0) {
        const id = random.pick(all);
        gone.set(id, (await service().remove(id)).undo);
      } else if (what === 2 && gone.size > 0) {
        const id = random.pick([...gone.keys()]);
        await gone.get(id)!();
        gone.delete(id);
      } else {
        day += 1;
        const routine = random.pick([ROUTINE, PRESS_ONLY, BENCH_ONLY]);
        const warmup = random.below(5) === 0;
        const id = await train(day, {
          ...{ routine, warmup },
          kg: random.pick([20, 40, 60]),
          repeat: random.pick([[], [BENCH], [PRESS], [BENCH, PRESS]]),
        });
        const left: Record<string, unknown> = {};
        const done = (await log()).find((w) => w.id === id)!.exercises;
        for (const { key } of warmup ? [] : done) left[key] = await store.get("hold", key);
        finishes.push({ id, left });
      }
      for (const key of [BENCH, PRESS]) {
        const newest = finishes.filter(({ id, left }) => !gone.has(id) && key in left).at(-1);
        const hold = newest?.left[key] ?? null;
        expect({ seed, step, key, hold: await store.get("hold", key) }).toEqual({
          ...{ seed, step, key, hold },
        });
        checked += 1;
      }
    }
  }
  expect(checked).toBe(30 * 16 * 2);
}, 60_000);
