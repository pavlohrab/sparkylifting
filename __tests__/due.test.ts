import type { Muscle } from "../src/catalog/types";
import { NO_BODY } from "../src/core/body";
import type { Body, Mark, Moment } from "../src/core/body";
import { dueMuscles } from "../src/core/due";
import type { MuscleSets } from "../src/core/due";

const TODAY = "2026-12-27";

/** `on(20)` is 20 December at noon. */
const on = (date: number, hour = 12): Moment => {
  const day = `2026-12-${String(date).padStart(2, "0")}`;
  return { day, at: `${day}T${String(hour).padStart(2, "0")}:00:00.000Z` };
};
const got = (muscle: Muscle, sets: number, date = "2026-12-24"): MuscleSets => ({
  muscle,
  date,
  sets,
});
const mark = (
  kind: Mark["kind"],
  muscle: Muscle,
  from: Moment,
  to: Moment | null = null,
): Mark => ({ id: `${kind}-${muscle}`, muscle, kind, from, to });
const body = (parts: Partial<Body>): Body => ({ ...NO_BODY, ...parts });

type Options = Parameters<typeof dueMuscles>[2];
const due = (sets: MuscleSets[], options: Partial<Options> = {}, today = TODAY) =>
  dueMuscles(sets, today, {
    minSets: 4,
    watched: ["chest"],
    planned: [],
    snoozedUntil: null,
    body: NO_BODY,
    ...options,
  });
/** A workout that trained none of the watched muscles of most tests. */
const other = got("calves", 3);

describe("dueMuscles", () => {
  it("counts 3.5 sets as due and 4 as done, the fewest first", () => {
    const sets = [got("chest", 2), got("chest", 1.5, "2026-12-20"), got("lats", 4)];

    expect(due(sets, { watched: ["chest", "lats", "biceps"] })).toEqual([
      { muscle: "biceps", sets: 0 },
      { muscle: "chest", sets: 3.5 },
    ]);
  });

  it("takes a lower goal", () => {
    expect(due([got("chest", 3)], { minSets: 3 })).toEqual([]);
  });

  it("doesn't remind of a muscle on the day you trained it", () => {
    expect(due([got("chest", 2, TODAY)])).toEqual([]);
    expect(due([got("chest", 2, "2026-12-26")])).toEqual([{ muscle: "chest", sets: 2 }]);
  });

  it("leaves out sets from 9 days ago", () => {
    expect(due([got("chest", 4, "2026-12-18")])).toEqual([{ muscle: "chest", sets: 0 }]);
  });

  it("reminds of a muscle that was never trained", () => {
    expect(due([other])).toEqual([{ muscle: "chest", sets: 0 }]);
  });

  it("leaves out a muscle that isn't watched or is planned", () => {
    expect(due([other], { watched: ["lats"] })).toEqual([{ muscle: "lats", sets: 0 }]);
    expect(due([other], { planned: ["chest"] })).toEqual([]);
  });

  it("says nothing before the first workout or after 28 days without one", () => {
    expect(due([])).toEqual([]);
    expect(due([got("calves", 3, "2026-11-29")])).toEqual([]);
    expect(due([got("calves", 3, "2026-11-30")])).toHaveLength(1);
  });

  it("waits after a snooze until the next week starts", () => {
    const snoozed = { snoozedUntil: "2026-12-28" };

    expect(due([other], snoozed)).toEqual([]);
    expect(due([other], snoozed, "2026-12-28")).toHaveLength(1);
  });

  it("never reminds of the delts with a left shoulder injury", () => {
    const injured = body({
      injuries: [{ id: "a", area: "shoulder", side: "left", cleared: null, from: on(1), to: null }],
    });

    expect(
      due([other], { watched: ["front-delts", "side-delts", "rear-delts"], body: injured }),
    ).toEqual([]);
  });

  it("leaves out what hurts, is sore or is back", () => {
    const hurt = body({ marks: [mark("hurt", "chest", on(26))] });
    const sore = body({ marks: [mark("sore", "chest", on(27))] });
    const healed = body({ over: [mark("hurt", "chest", on(10), on(12))] });
    const trained = body({ ...healed, trainedMuscles: { chest: on(14).at } });

    expect(due([other], { body: hurt })).toEqual([]);
    expect(due([other], { body: healed })).toEqual([]);
    expect(due([other], { body: sore })).toEqual([]);
    expect(due([other], { body: trained })).toHaveLength(1);
  });
});
