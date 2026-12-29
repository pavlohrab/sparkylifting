/** A workout that somebody picks and that gets easier for tired legs says so and keeps its name. */
import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import type { DayFacts } from "../../../src/cardio/services/types";
import { mockStore } from "../../../src/services/store/mockStore";

const DAY = "2026-12-28";
const TIRED = "You may not be rested yet, so do the easy version today.";
const SORE = "Your legs are sore, so keep it easy and flat today.";

function open(facts: DayFacts) {
  let n = 0;
  return liveCardio(cardioStore(mockStore()), {
    now: () => new Date(2026, 11, 28, 10).getTime(),
    newId: () => `c${++n}`,
    facts: async () => facts,
  });
}

test.each([
  [{ legsPrev: true }, TIRED],
  [{ sore: true }, SORE],
  [{}, ""],
])("the picked workout says why before Start: %j", async (facts, why) => {
  const offer = await open(facts).today(DAY, "tread", "tread-waves");
  expect(offer).toMatchObject({ state: "offer", why });
});

test("made easier it keeps its name, and no part says up without a hill", async () => {
  const cardio = open({ legsPrev: true });
  await cardio.start({ id: "tread-waves" }, DAY);
  const { running } = (await cardio.running())!;
  expect(running.eased).toBe(true);
  expect(running.session.name).toBe("Gentle waves");
  expect(running.steps.map((s) => s.name)).not.toContain("Up");
  expect(running.steps.map((s) => s.name)).not.toContain("Down a little");
});

test("another workout in its place has its own name", async () => {
  const cardio = liveCardio(cardioStore(mockStore()), {
    now: () => new Date(2026, 11, 28, 10).getTime(),
    newId: () => "c1",
    facts: async () => ({ hurt: ["knee"] }),
  });
  await cardio.start({ id: "run-brisk" }, DAY);
  const { running } = (await cardio.running())!;
  expect(running.session.name).not.toBe("Brisk run");
});
