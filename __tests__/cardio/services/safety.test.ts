/** A person who hurt stays safe, also when the app is killed or a row is broken. */
import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import type { CardioDeps } from "../../../src/cardio/services/types";
import type { Mark } from "../../../src/core/body";
import { mockStore } from "../../../src/services/store/mockStore";

const DAY = "2026-12-28";

function setup(deps: CardioDeps = {}) {
  const local = mockStore();
  const clock = { now: new Date(2026, 11, 28, 10).getTime() };
  let n = 0;
  const open = (store = local) =>
    liveCardio(cardioStore(store), { now: () => clock.now, newId: () => `c${++n}`, ...deps });
  const wait = (min: number) => (clock.now += min * 60_000);
  const hurtMarks = async () =>
    (await local.list<Mark>("mark")).filter((m) => m.kind === "hurt" && !m.to);
  const put = (kind: "cardio" | "cardio-you" | "mark", id: string, value: unknown) =>
    cardioStore(local).write([{ kind, id, value, ifChange: 0 }]);
  return { local, open, wait, clock, hurtMarks, put };
}

test("Do as planned never opens a machine that an injury closes", async () => {
  const t = setup({ facts: async () => ({ hurt: ["knee"], injured: ["knee"] }) });
  const cardio = t.open();
  await cardio.doAsPlanned("row-r1", DAY);
  expect(await cardio.today(DAY, "row")).toMatchObject({
    line: "Your knee is injured, so no rowing today.",
    can: false,
    injury: true,
  });
  await cardio.start({ id: "row-r1" }, DAY);
  expect((await cardio.running())!.running.session.machine).toBe("tread");
});

test.each(["finish", "discard"] as const)("Do as planned is over after %s", async (end) => {
  const t = setup();
  const cardio = t.open();
  await cardio.doAsPlanned("tread-walk-10m", DAY);
  await cardio.start({ id: "tread-walk-10m" }, DAY);
  t.wait(5);
  if (end === "finish") await cardio.finish("c1", { hurt: "knee" });
  else await cardio.discard();
  expect((await cardio.you()).asDone).toEqual({});
});

test.each(["hurt", "finish", "short finish", "no workout"])(
  "a head pain is kept from the moment it is told: %s",
  async (when) => {
    const t = setup();
    const cardio = t.open();
    if (when !== "no workout") await cardio.start({ id: "tread-walk-10m" }, DAY);
    t.wait(when === "finish" ? 5 : 0.5);
    if (when === "hurt") {
      await cardio.hurt("head", "worse");
      await cardio.hurt("knee", "worse");
      await cardio.finish("c1", { hurt: "knee" });
      await cardio.discard();
    } else if (when === "no workout") await cardio.hurt("head", "worse");
    else await cardio.finish("c1", { hurt: "head" });
    if (when === "finish") await cardio.remove("c1");
    await t.open().discard();
    expect((await t.open().you()).lost).toHaveLength(1);
    expect(await t.open().today("2026-12-30", "tread")).toMatchObject({ state: "closed" });
  },
);

test("Discard tapped right after Save does not throw the workout away", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.start({ id: "tread-walk-10m" }, DAY);
  t.wait(5);
  await Promise.all([cardio.finish("c1"), cardio.discard()]);
  expect(await cardio.list()).toHaveLength(1);
});

test("a second pain does not start a stopped workout again or hide the chest", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.start({ id: "tread-walk-10m" }, DAY);
  t.wait(3);
  await cardio.chestPain();
  expect(await cardio.hurt("knee", "little")).toBe("stop");
  expect((await cardio.running())!.running.hurt).toBe("chest-pain");
  expect(await t.hurtMarks()).not.toHaveLength(0);
});

test("chest pain chosen on Finish closes the next day, the timer too", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.start({ id: "tread-walk-10m" }, DAY);
  t.wait(0.5);
  await cardio.finish("c1", { hurt: "chest-pain" });
  await cardio.discard();
  const timer = { pattern: "30/30" as const };
  expect(await cardio.start({ timer }, "2026-12-29")).toMatchObject({ state: "closed" });
});

test("a chest pain after the phone clock was set back still closes", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.chestPain();
  await cardio.doctorSaidYes();
  t.clock.now -= 3 * 86_400_000;
  await cardio.chestPain();
  expect(await cardio.today(DAY, "tread")).toMatchObject({ state: "closed" });
});

test.each(["hurt", "chestPain", "finish"] as const)(
  "a pain stays when one write fails: %s",
  async (how) => {
    const t = setup();
    await t.open().start({ id: "tread-walk-10m" }, DAY);
    t.wait(3);
    let fail = true;
    const cardio = t.open({
      ...t.local,
      write: async (...args) => {
        if (!fail) return t.local.write(...args);
        fail = false;
        throw new Error("disk");
      },
    });
    if (how === "hurt") await cardio.hurt("knee", "worse");
    else if (how === "finish") await cardio.finish("c1", { hurt: "knee" });
    else await cardio.chestPain();
    if (how === "chestPain") expect((await cardio.you()).warning).not.toBeNull();
    else expect(await t.hurtMarks()).toHaveLength(2);
  },
);

test("a phone clock set back does not stop the clock", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.start({ id: "tread-walk-20m" }, DAY);
  t.wait(-60);
  await cardio.running();
  t.wait(5);
  expect((await cardio.running())!.position).toBe(300);
});

test("rows of a newer version or broken ones crash nothing and lose no pain", async () => {
  const t = setup();
  await t.put("cardio-you", "you", { plan: { id: "swim-9", week: 2 }, opened: 3, lost: "x" });
  await t.put("cardio", "new", { uid: "new", machine: "surf", date: "soon", steps: 7 });
  await t.put("cardio", "odd", 7);
  await t.put("cardio", "wrist", { uid: "wrist", machine: "tread", date: DAY, hurt: "wrist" });
  await t.put("mark", "m", { id: "m", muscle: "quads", kind: "sore", to: null });
  const cardio = t.open();
  // An unknown place counts as "other": easy only
  await expect(cardio.today("2026-12-29")).resolves.toMatchObject({ eased: true });
  await expect(cardio.suggest("2026-12-29", "tread")).resolves.toBeDefined();
  await expect(cardio.plan("2026-12-29")).resolves.toBeNull();
  await cardio.hurt("knee", "worse");
  expect((await t.hurtMarks()).map((m) => m.muscle)).toContain("quads");
  await cardio.setSettings({ coach: "talk" });
  expect((await cardio.you()).plan).toEqual({ id: "swim-9", week: 2 });
  expect(await cardioStore(t.local).list("cardio")).toHaveLength(3);
});

test("no jumps after legs", async () => {
  const t = setup({ facts: async () => ({ legs: true }) });
  const cardio = t.open();
  await cardio.start({ timer: { pattern: "30/30", options: { ex: "jump-rope" } } }, DAY);
  expect((await cardio.running())!.running.session.machine).toBe("tread");
});

test("after a long break a picked hard workout comes easier", async () => {
  const t = setup();
  for (const d of [1, 2, 3, 4, 5, 6])
    await t.put("cardio", `o${d}`, {
      uid: `o${d}`,
      id: "tread-walk-10m",
      machine: "tread",
      date: `2026-09-0${d}`,
      day: Date.UTC(2026, 8, d) / 86_400_000,
      done: 600,
    });
  const cardio = t.open();
  expect(await cardio.start({ id: "tread-fartlek" }, DAY)).toMatchObject({ state: "started" });
  const { steps } = (await cardio.running())!.running;
  expect(Math.max(...steps.map((s) => s.effort))).toBeLessThanOrEqual(3);
});
