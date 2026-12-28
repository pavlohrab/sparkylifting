import type { Plan } from "../src/core/week";
import { openStore } from "../src/services/store/openStore";
import type { Link, LocalStore } from "../src/services/store/storeTypes";
import { pushPlan, toPlanBody } from "../src/sync/plan";
import { saveWorkoutPlanPayloadSchema, type WorkoutPlanTemplate } from "../src/sync/serverTypes";
import type { SyncServer } from "../src/sync/syncTypes";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

const ACCOUNT = "ann";
const TODAY = "2026-12-28";
const NAMES: Record<string, string> = { push: "Push", pull: "Pull", legs: "Legs" };
/** The preset of each routine on the server. */
const PRESETS: Record<string, number> = { push: 11, pull: 12, legs: 13 };

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const plan = (part: Partial<Plan> = {}): Plan => ({
  start: "2026-12-01",
  order: ["push", "pull", "legs"],
  daysPerWeek: 3,
  mode: "in-order",
  weekday: {},
  ...part,
});

const linkOf = (serverId: string | null, state: Link["state"]): Link => ({
  serverId,
  state,
  sentChange: 1,
  revision: null,
  original: null,
});

async function addRoutine(id: string, state: Link["state"] | null = "linked") {
  await store.write(
    [
      {
        kind: "routine",
        id,
        value: { id, name: NAMES[id], folder: null, sport: "lift", exercises: [] },
      },
    ],
    state === null
      ? []
      : [
          {
            account: ACCOUNT,
            kind: "routine",
            id,
            link: linkOf(state === "linked" ? String(PRESETS[id]) : null, state),
          },
        ],
  );
}
const addRoutines = async () => {
  for (const id of ["push", "pull", "legs"]) await addRoutine(id);
};

const writePlan = (value: Plan | null) => store.write([{ kind: "plan", id: "current", value }]);
const planLink = () => store.link(ACCOUNT, "plan", "current");
const run = (server: SyncServer) => pushPlan(store, server, ACCOUNT, TODAY);
const count = (server: ReturnType<typeof fakeServer>, name: keyof SyncServer) =>
  server.requests.filter((one) => one === name).length;

/** A plan as the server has it, in order unless `part` says more. */
const onServer = (
  id: number,
  presets: number[],
  part: Partial<WorkoutPlanTemplate> = {},
): WorkoutPlanTemplate => ({
  id,
  user_id: "user",
  plan_name: "Web plan",
  description: "Made on the web",
  start_date: "2026-11-02",
  end_date: null,
  is_active: true,
  schedule_type: "sequential",
  entry_mode: "prompt",
  assignments: presets.map((preset, i) => ({
    id: id * 100 + i,
    day_of_week: null,
    session_index: i + 1,
    session_name: `Day ${i + 1}`,
    sort_order: i,
    workout_preset_id: preset,
    exercise_id: null,
    sets: [],
  })),
  ...part,
});

const activeNames = (server: ReturnType<typeof fakeServer>) =>
  server.data.plans.filter((p) => p.is_active).map((p) => p.plan_name);

describe("toPlanBody", () => {
  const presetIdOf = (id: string) => String(PRESETS[id]);

  it("sends a plan in order with one session for each routine, also a repeated one", () => {
    const body = toPlanBody(
      plan({ order: ["push", "pull", "legs", "push"], daysPerWeek: 4 }),
      NAMES,
      presetIdOf,
    );
    expect(body).toEqual({
      plan_name: "SparkyLifting",
      description: "SparkyLifting, 4 days a week",
      start_date: "2026-12-01",
      end_date: null,
      is_active: true,
      schedule_type: "sequential",
      entry_mode: "prompt",
      assignments: [
        ["Push", "11"],
        ["Pull", "12"],
        ["Legs", "13"],
        ["Push", "11"],
      ].map(([name, preset], i) => ({
        day_of_week: null,
        session_index: i + 1,
        session_name: name,
        sort_order: i,
        workout_preset_id: preset,
        sets: [],
      })),
    });
    expect(saveWorkoutPlanPayloadSchema.parse(body)).toEqual(body);
  });

  it("sends a plan on fixed days with the day of each routine", () => {
    const body = toPlanBody(
      plan({
        mode: "fixed",
        order: ["push", "pull", "legs", "push"],
        weekday: { push: 1, pull: 3, legs: 0 },
      }),
      NAMES,
      presetIdOf,
    );
    expect(body.schedule_type).toBe("weekly");
    expect(body.assignments.map((a) => a.day_of_week)).toEqual([1, 3, 0, 1]);
    expect(body.assignments.map((a) => a.session_index)).toEqual([null, null, null, null]);
    expect(body.assignments.map((a) => a.sort_order)).toEqual([0, 1, 2, 3]);
  });

  it("says one day in the singular", () => {
    expect(toPlanBody(plan({ daysPerWeek: 1 }), NAMES, presetIdOf).description).toBe(
      "SparkyLifting, 1 day a week",
    );
  });
});

describe("pushPlan", () => {
  it("leaves out a routine that the server refuses", async () => {
    await addRoutine("push");
    await addRoutine("pull", "kept");
    await addRoutine("legs");
    await writePlan(plan());
    const server = fakeServer();
    await run(server);
    expect(server.data.plans).toHaveLength(1);
    const sent = server.data.plans[0]!.assignments!;
    expect(sent.map((a) => [a.workout_preset_id, a.session_index])).toEqual([
      [11, 1],
      [13, 2],
    ]);
  });

  it.each([null, "sending" as const, "deleting" as const])(
    "waits while a routine isn't linked (%s)",
    async (state) => {
      await addRoutine("push");
      await addRoutine("pull", state);
      await addRoutine("legs");
      await writePlan(plan());
      const server = fakeServer();
      await run(server);
      expect(server.requests).toEqual([]);
      expect(await planLink()).toBeNull();
    },
  );

  it("sends nothing when no routine is left", async () => {
    await addRoutine("push", "kept");
    await writePlan(plan({ order: ["push", "gone"] }));
    const server = fakeServer();
    await run(server);
    expect(server.requests).toEqual([]);
  });

  it("makes our plan once, and asks nothing while nothing changes", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer();
    await run(server);
    expect(await planLink()).toMatchObject({ serverId: "1", state: "linked", sentChange: 1 });
    const requests = server.requests.length;
    await run(server);
    expect(server.requests).toHaveLength(requests);
  });

  it("takes an active plan with the same content as ours", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer({ plans: [onServer(5, [11, 12, 13])] });
    await run(server);
    expect(count(server, "savePlan")).toBe(0);
    expect(server.data.plans).toEqual([onServer(5, [11, 12, 13])]);
    expect(await planLink()).toMatchObject({ serverId: "5", state: "linked", sentChange: 1 });
  });

  it("switches other active plans off when it takes one as ours", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer({ plans: [onServer(5, [11, 12, 13]), onServer(6, [13])] });
    await run(server);
    expect(server.data.plans.map((p) => p.is_active)).toEqual([true, false]);
    expect(server.data.plans).toHaveLength(2);
  });

  it("takes a plan on the same days as ours", async () => {
    await addRoutines();
    await writePlan(plan({ mode: "fixed", weekday: { push: 1, pull: 3, legs: 5 } }));
    const theirs = onServer(5, [13, 11, 12], { schedule_type: "weekly" });
    theirs.assignments!.forEach((a, i) => {
      a.day_of_week = [5, 1, 3][i]!;
      a.session_index = null;
    });
    const server = fakeServer({ plans: [theirs] });
    await run(server);
    expect(count(server, "savePlan")).toBe(0);
    expect((await planLink())?.serverId).toBe("5");
  });

  it.each([
    ["another order", onServer(5, [12, 11, 13])],
    ["another kind of schedule", onServer(5, [11, 12, 13], { schedule_type: "weekly" })],
    ["one more session", onServer(5, [11, 12, 13, 11])],
  ])("doesn't take a plan with %s as ours", async (_, theirs) => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer({ plans: [theirs] });
    await run(server);
    expect(server.data.plans).toHaveLength(2);
    expect(activeNames(server)).toEqual(["SparkyLifting"]);
  });

  const withSets = (): WorkoutPlanTemplate => {
    const theirs = onServer(5, [11, 14]);
    theirs.assignments![1] = {
      ...theirs.assignments![1]!,
      workout_preset_id: null,
      exercise_id: "exercise-1",
      sets: [{ id: 7, set_number: 1, set_type: "working", reps: 5, weight: 40, notes: "slow" }],
    };
    return theirs;
  };

  it("makes ours the only active plan and keeps theirs as it was", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer({ plans: [withSets()] });
    await run(server);
    expect(activeNames(server)).toEqual(["SparkyLifting"]);
    const theirs = server.data.plans[0]!;
    const before = withSets();
    expect(theirs).toEqual({
      ...before,
      is_active: false,
      assignments: [
        // The fake, as the server, keeps no empty exercise id
        { ...before.assignments![0], exercise_id: undefined },
        {
          ...before.assignments![1],
          sets: [{ set_number: 1, set_type: "working", reps: 5, weight: 40, notes: "slow" }],
        },
      ].map((a) => JSON.parse(JSON.stringify(a)) as unknown),
    });
  });

  it("also switches off a plan that starts later, and leaves an ended one", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer({
      plans: [
        onServer(5, [13], { plan_name: "Later", start_date: "2027-02-01" }),
        onServer(6, [13], { plan_name: "Over", end_date: "2026-11-30" }),
      ],
    });
    await run(server);
    expect(activeNames(server)).toEqual(["Over", "SparkyLifting"]);
  });

  /** The answer to a write of a plan is lost, or the request never leaves. */
  const stopAt = (server: ReturnType<typeof fakeServer>, nth: number): SyncServer => {
    let writes = 0;
    return {
      ...server,
      savePlan: (...args) =>
        ++writes === nth ? Promise.reject(new Error("Stopped")) : server.savePlan(...args),
    };
  };

  it.each(["after the answer to the first is lost", "before the second"])(
    "ends the same when a run stops between the two requests, %s",
    async (where) => {
      await addRoutines();
      await writePlan(plan());
      const server = fakeServer({ plans: [onServer(5, [13])] });
      if (where === "before the second") {
        await expect(run(stopAt(server, 2))).rejects.toThrow("Stopped");
      } else {
        server.loseNext("savePlan");
        await expect(run(server)).rejects.toThrow("No answer");
      }
      await run(server);
      expect(server.data.plans.map((p) => [p.plan_name, p.is_active])).toEqual([
        ["Web plan", false],
        ["SparkyLifting", true],
      ]);
      expect(server.data.plans[0]!.assignments).toHaveLength(1);
      expect(await planLink()).toMatchObject({ serverId: "6", state: "linked" });
    },
  );

  it("makes one plan when the answer to the create is lost", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer();
    server.loseNext("savePlan");
    await expect(run(server)).rejects.toThrow("No answer");
    expect(await planLink()).toMatchObject({ serverId: null, state: "sending" });
    await run(server);
    expect(server.data.plans).toHaveLength(1);
    expect(await planLink()).toMatchObject({ serverId: "1", state: "linked" });
    expect(count(server, "savePlan")).toBe(1);
  });

  it("finds a lost create also after an edit, and then sends the edit", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer();
    server.loseNext("savePlan");
    await expect(run(server)).rejects.toThrow("No answer");
    await writePlan(plan({ order: ["legs", "push"] }));
    await run(server);
    expect(server.data.plans).toHaveLength(1);
    expect(server.data.plans[0]!.assignments!.map((a) => a.workout_preset_id)).toEqual([13, 11]);
    expect(await planLink()).toMatchObject({ serverId: "1", state: "linked", sentChange: 2 });
  });

  it("finds a lost create that was switched off on the web, and leaves both as they are", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer();
    server.loseNext("savePlan");
    await expect(run(server)).rejects.toThrow("No answer");
    server.data.plans[0]!.is_active = false;
    server.data.plans.push(onServer(5, [13]));
    await run(server);
    expect(server.data.plans.map((p) => p.is_active)).toEqual([false, true]);
    expect((await planLink())?.serverId).toBe("1");
  });

  async function sent(server = fakeServer()) {
    await addRoutines();
    await writePlan(plan());
    await run(server);
    return server;
  }

  it("sends an edit to the same plan and leaves a plan activated on the web active", async () => {
    const server = await sent();
    server.data.plans.push(onServer(5, [13]));
    await writePlan(plan({ daysPerWeek: 5 }));
    await run(server);
    expect(server.data.plans.map((p) => [p.plan_name, p.is_active])).toEqual([
      ["SparkyLifting", true],
      ["Web plan", true],
    ]);
    expect(server.data.plans[0]!.description).toBe("SparkyLifting, 5 days a week");
    expect(await planLink()).toMatchObject({ serverId: "1", sentChange: 2 });
  });

  it("doesn't switch ours on again when the person changed to another on the web", async () => {
    const server = await sent();
    server.data.plans[0]!.is_active = false;
    server.data.plans.push(onServer(5, [13]));
    await writePlan(plan({ daysPerWeek: 5 }));
    await run(server);
    expect(activeNames(server)).toEqual(["Web plan"]);
    expect(server.data.plans[0]!.description).toBe("SparkyLifting, 5 days a week");
  });

  it("doesn't switch ours on again when it was ended on the web for another", async () => {
    const server = await sent();
    server.data.plans[0]!.end_date = "2026-12-20";
    server.data.plans.push(onServer(5, [13]));
    await writePlan(plan({ daysPerWeek: 5 }));
    await run(server);
    expect(activeNames(server)).toEqual(["Web plan"]);
  });

  it("doesn't take a plan on other days as ours", async () => {
    await addRoutines();
    await writePlan(plan({ mode: "fixed", weekday: { push: 1, pull: 3, legs: 5 } }));
    const theirs = onServer(5, [11, 12, 13], { schedule_type: "weekly" });
    theirs.assignments!.forEach((a, i) => {
      a.day_of_week = [2, 3, 5][i]!;
      a.session_index = null;
    });
    const server = fakeServer({ plans: [theirs] });
    await run(server);
    expect(activeNames(server)).toEqual(["SparkyLifting"]);
    expect(server.data.plans).toHaveLength(2);
  });

  it("keeps the way of entry and the end of a plan that it switches off", async () => {
    await addRoutines();
    await writePlan(plan());
    const part = {
      schedule_type: "weekly",
      entry_mode: "prefill",
      end_date: "2027-03-01",
    } as const;
    const server = fakeServer({ plans: [onServer(5, [13], part)] });
    await run(server);
    expect(server.data.plans[0]).toMatchObject({ ...part, is_active: false });
  });

  /** An older install left a plan like ours there, and the person switched it off. */
  const older = () =>
    onServer(4, [11, 12, 13], {
      plan_name: "SparkyLifting",
      start_date: "2026-12-01",
      is_active: false,
    });

  it("doesn't take an older plan like ours for a create that never arrived", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer({ plans: [older()] });
    server.failNext("savePlan", 500);
    await expect(run(server)).rejects.toThrow();
    await run(server);
    expect(server.data.plans.map((p) => p.is_active)).toEqual([false, true]);
    expect((await planLink())?.serverId).toBe("5");
  });

  it("doesn't remove an older plan like ours after a create that never arrived", async () => {
    await addRoutines();
    await writePlan(plan());
    const server = fakeServer({ plans: [older()] });
    server.failNext("savePlan", 500);
    await expect(run(server)).rejects.toThrow();
    await writePlan(null);
    await run(server);
    expect(server.data.plans).toEqual([older()]);
  });

  /** A kill before or after the nth request or write of the store. */
  describe.each(["first send", "edit", "delete"] as const)("stopped during a %s", (what) => {
    it.each(["before", "after"] as const)("ends right when stopped %s each step", async (when) => {
      for (let nth = 1; ; nth++) {
        db.close();
        db = createRawTestDb();
        store = await openStore(db);
        await addRoutines();
        await writePlan(plan());
        const server = fakeServer({ plans: [onServer(5, [13]), onServer(6, [12]), older()] });
        if (what !== "first send") await run(server);
        if (what === "edit") await writePlan(plan({ daysPerWeek: 5 }));
        if (what === "delete") await writePlan(null);

        let steps = 0;
        const step =
          <A extends unknown[], T>(work: (...args: A) => Promise<T>) =>
          async (...args: A): Promise<T> => {
            const stops = ++steps === nth;
            if (stops && when === "before") throw new Error("Stopped");
            const answer = await work(...args);
            if (stops) throw new Error("Stopped");
            return answer;
          };
        const stopped = await pushPlan(
          { ...store, write: step(store.write) },
          {
            ...server,
            plans: step(server.plans),
            savePlan: step(server.savePlan),
            removePlan: step(server.removePlan),
          },
          ACCOUNT,
          TODAY,
        ).then(
          () => false,
          () => true,
        );
        await run(server);

        const others = server.data.plans.filter((p) => [4, 5, 6].includes(p.id));
        const ours = server.data.plans.filter((p) => ![4, 5, 6].includes(p.id));
        expect(others.map((p) => [p.id, p.assignments!.length])).toEqual([
          [5, 1],
          [6, 1],
          [4, 3],
        ]);
        expect(others.filter((p) => p.is_active)).toEqual([]);
        expect(ours.map((p) => p.is_active)).toEqual(what === "delete" ? [] : [true]);
        if (!stopped) break;
      }
    });
  });

  it("keeps the plan on the phone when the server no longer has it", async () => {
    const server = await sent();
    server.data.plans.length = 0;
    await writePlan(plan({ daysPerWeek: 5 }));
    await run(server);
    expect(await planLink()).toMatchObject({ serverId: "1", state: "kept" });
    const requests = server.requests.length;
    await writePlan(plan({ daysPerWeek: 2 }));
    await run(server);
    expect(server.requests).toHaveLength(requests);
    expect(server.data.plans).toEqual([]);
  });

  it("removes a deleted plan once", async () => {
    const server = await sent();
    await writePlan(null);
    await run(server);
    await run(server);
    expect(server.data.plans).toEqual([]);
    expect(count(server, "removePlan")).toBe(1);
    expect(await planLink()).toBeNull();
  });

  it("clears the link when the answer to a delete was lost", async () => {
    const server = await sent();
    await writePlan(null);
    server.loseNext("removePlan");
    await expect(run(server)).rejects.toThrow("No answer");
    expect((await planLink())?.state).toBe("deleting");
    await run(server);
    expect(await planLink()).toBeNull();
  });

  it.each([false, true])(
    "makes one plan when a delete is undone (the delete arrived: %s)",
    async (arrived) => {
      const server = await sent();
      await writePlan(null);
      if (arrived) server.loseNext("removePlan");
      else server.failNext("removePlan", 500);
      await expect(run(server)).rejects.toThrow();
      await writePlan(plan());
      await run(server);
      expect(activeNames(server)).toEqual(["SparkyLifting"]);
      expect(server.data.plans).toHaveLength(1);
      expect(await planLink()).toMatchObject({ serverId: "2", state: "linked" });
    },
  );

  it.each([false, true])(
    "leaves no plan when it is deleted after a lost create (the create arrived: %s)",
    async (arrived) => {
      await addRoutines();
      await writePlan(plan());
      const server = fakeServer();
      if (arrived) server.loseNext("savePlan");
      else server.failNext("savePlan", 500);
      await expect(run(server)).rejects.toThrow();
      await writePlan(null);
      await run(server);
      expect(server.data.plans).toEqual([]);
      expect(await planLink()).toBeNull();
    },
  );
});
