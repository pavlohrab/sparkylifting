/** A pain that was told stays, and a killed app comes back where it was. */
import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import type { CardioDeps } from "../../../src/cardio/services/types";
import type { Mark } from "../../../src/core/body";
import { mockStore } from "../../../src/services/store/mockStore";

const DAY = "2026-12-28";

function setup() {
  const local = mockStore();
  const clock = { now: new Date(2026, 11, 28, 10).getTime() };
  let n = 0;
  const open = (deps: CardioDeps = {}) =>
    liveCardio(cardioStore(local), { now: () => clock.now, newId: () => `c${++n}`, ...deps });
  const wait = (min: number) => (clock.now += min * 60_000);
  return { local, open, wait };
}
const hurtMarks = async (t: ReturnType<typeof setup>) =>
  (await t.local.list<Mark>("mark")).filter((m) => m.kind === "hurt" && !m.to).map((m) => m.muscle);

test("a shoulder told in the middle is marked at once and stays after the app is killed", async () => {
  const t = setup();
  await t.open().start({ id: "tread-walk-20m" }, DAY);
  t.wait(3);
  expect(await t.open().hurt("shoulder", "little")).toBe("eased");
  expect(await hurtMarks(t)).toEqual(
    expect.arrayContaining(["front-delts", "side-delts", "rear-delts", "rotator-cuff"]),
  );
  t.wait(2);
  const view = await t.open().running();
  expect(view).toMatchObject({ position: 300, paused: false });
  expect(view!.running.hurt).toBe("shoulder");
  await t.open().discard();
  expect(await hurtMarks(t)).toContain("front-delts");
  expect(await t.open().today(DAY, "row")).toMatchObject({
    line: "Your shoulder hurts, so no rowing today.",
  });
});

test("a paused workout comes back with the same time after the app is killed", async () => {
  const t = setup();
  await t.open().start({ machine: "tread" }, DAY);
  t.wait(4);
  await t.open().pause();
  t.wait(300);
  expect(await t.open().running()).toMatchObject({ position: 240, paused: true });
});

test("what hurt on Finish is marked too", async () => {
  const t = setup();
  await t.open().start({ id: "tread-walk-10m" }, DAY);
  t.wait(3);
  await t.open().finish("c1", { hurt: "knee" });
  expect(await hurtMarks(t)).toEqual(expect.arrayContaining(["quads", "hamstrings"]));
});

test("what was said on Finish to hurt stays when the workout is thrown away later", async () => {
  const t = setup();
  await t.open().start({ id: "tread-walk-10m" }, DAY);
  t.wait(3);
  const chosen = { Shoulder: "shoulder", Knee: "knee", "": null } as const;
  await t.open().say({ feel: null, answer: { chosen } });
  await t.open().goOn();
  await t.open().discard();
  expect(await t.open().running()).toBeNull();
  expect(await hurtMarks(t)).toEqual(expect.arrayContaining(["front-delts", "quads"]));
  expect(new Set(await hurtMarks(t)).size).toBe((await hurtMarks(t)).length);
  // Something else has no muscle, and closes for a week
  expect((await t.open().you()).lost).toMatchObject([{ area: "other" }]);
});

test("a pain without a muscle, of a thrown away workout, closes for a week", async () => {
  const t = setup();
  await t.open().start({ id: "tread-walk-10m" }, DAY);
  t.wait(2);
  await t.open().hurt("head", "worse");
  await t.open().discard();
  expect(await t.open().today("2026-12-30", "tread")).toMatchObject({ state: "closed" });
  expect(await t.open().today("2027-01-05", "tread")).toMatchObject({ state: "offer" });
});

test("an injury of the app closes and says why", async () => {
  const t = setup();
  const cardio = t.open({ facts: async () => ({ hurt: ["knee"], injured: ["knee"] }) });
  await cardio.start({ id: "run-5k-w1-a" }, DAY);
  expect((await cardio.running())!.running.session.steps.some((s) => s.run)).toBe(false);
  expect(await cardio.today(DAY, "row")).toMatchObject({
    line: "Your knee is injured, so no rowing today.",
  });
});

test("Start on a new machine asks nothing, and a hard workout is locked", async () => {
  const t = setup();
  const cardio = t.open();
  expect(await cardio.start({ id: "tread-fartlek" }, DAY)).toEqual({ state: "locked" });
  expect(await cardio.start({ machine: "run" }, DAY)).toMatchObject({ state: "started" });
  expect((await cardio.running())!.running.session.id).toBe("run-1a");
  expect((await cardio.running())!.position).toBe(0);
});

test("old health answers in saved data close nothing", async () => {
  const t = setup();
  await cardioStore(t.local).write([
    {
      kind: "cardio-you",
      id: "you",
      value: { health: { signs: true }, answers: { row: { key: "long" } } },
      ifChange: 0,
    },
  ]);
  const cardio = t.open();
  expect(await cardio.today(DAY, "row")).toMatchObject({
    state: "offer",
    session: { id: "row-r1" },
  });
  expect(await cardio.you()).not.toHaveProperty("health");
});

test("Do as planned counts for today only", async () => {
  const t = setup();
  const records = [1, 2, 3, 4, 5, 6].map((d) => ({
    kind: "cardio" as const,
    id: `old${d}`,
    value: {
      uid: `old${d}`,
      id: "tread-walk-10m",
      machine: "tread",
      date: `2026-11-0${d}`,
      done: 600,
    },
    ifChange: 0,
  }));
  await cardioStore(t.local).write(records);
  const cardio = t.open({ facts: async () => ({ legs: true }) });
  await cardio.start({ id: "tread-fartlek" }, DAY);
  expect((await cardio.running())!.running.eased).toBe(true);
  await cardio.discard();
  await cardio.doAsPlanned("tread-fartlek", DAY);
  await cardio.start({ id: "tread-fartlek" }, DAY);
  expect((await cardio.running())!.running.eased).toBe(false);
});

test("the suggested workout with its length", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.setLength("tread", 20);
  expect(await cardio.suggest(DAY, "tread")).toMatchObject({
    first: "tread-walk-20m",
    more: ["tread-walk-10m", "tread-walk-30m"],
    plan: "walk",
  });
});

test("a pain told when no workout is left, or in under a minute, is marked all the same", async () => {
  const t = setup();
  expect(await t.open().hurt("knee", "worse")).toBe("stop");
  expect(await hurtMarks(t)).toContain("quads");
  await t.open().start({ id: "tread-walk-10m" }, DAY);
  expect(
    await t.open().finish((await t.open().running())!.running.uid, { hurt: "shoulder" }),
  ).toEqual({ state: "short" });
  expect(await hurtMarks(t)).toContain("front-delts");
});

test("something else on Finish leaves the knee that was said in the pause", async () => {
  const t = setup();
  await t.open().start({ id: "tread-walk-10m" }, DAY);
  t.wait(3);
  await t.open().hurt("knee", "little");
  await t.open().finish("c1", { hurt: "other" });
  expect((await t.open().list())[0]!.hurt).toBe("knee");
});
