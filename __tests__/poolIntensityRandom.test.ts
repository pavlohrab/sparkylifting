import { rowsNow, type Stage, type StageNow } from "../src/core/allowed";
import { type Body, type InjuryArea, NO_BODY } from "../src/core/body";
import { intensityOf, PARTS } from "../src/core/poolParts";
import type { Intensity, PoolPart, PoolPartId } from "../src/core/poolTypes";
import { type Swimmer, swimNow, type SwimPlan, type SwimRow } from "../src/core/swimNow";

const IDS = Object.keys(PARTS) as PoolPartId[];
const AREAS: InjuryArea[] = ["shoulder", "arm", "back", "hip", "knee", "ankle", "head", "other"];
const from = { day: "2026-03-02", at: "2026-03-02T08:00:00.000Z" };

let seed = 7;
const upTo = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const pick = <T>(list: readonly T[]): T => list[upTo(list.length)]!;

function swimmer(): Swimmer {
  const area = pick(AREAS);
  const injured = upTo(2) === 0;
  const body: Body = {
    ...NO_BODY,
    injuries: injured
      ? [{ id: "i", area, side: "left", cleared: null, from, to: null }]
      : NO_BODY.injuries,
    marks: upTo(3)
      ? []
      : [{ id: "m", muscle: pick(PARTS[pick(IDS)].main), kind: "hurt", from, to: null }],
  };
  const comeback: StageNow | null =
    injured && upTo(2)
      ? {
          area,
          side: "left",
          stage: (upTo(5) + 1) as Stage,
          throwStep: 0,
          goodThrowDays: 0,
          slowly: upTo(2) === 0,
        }
      : null;
  return {
    body,
    comeback,
    rows: rowsNow(comeback, [], body),
    level: 400,
    pace: 118,
    poolMeters: 25,
  };
}

const bare = (rows: SwimRow[]) =>
  rows.map(({ now }) => now && { ...now, intensity: undefined, id: now.part });

test("an intensity never changes what is done, and never gets through where it is closed", () => {
  for (let round = 0; round < 600; round++) {
    const state = swimmer();
    const parts: PoolPart[] = Array.from({ length: 1 + upTo(5) }, () => ({
      ...PARTS[pick(IDS)].usual,
    }));
    const hard = parts.map((part) => ({ ...part, intensity: 100 as Intensity }));
    const plan = (list: PoolPart[]): SwimPlan => ({
      parts: list,
      place: pick(["team"] as const),
      noBall: false,
      easy: false,
      noCornerFrom: null,
      asPlanned: [],
      accepted: {},
      done: {},
    });
    const old = swimNow(plan(parts), state);
    const rows = swimNow(plan(hard), state);
    expect(bare(rows)).toEqual(bare(old));
    const fastClosed = swimNow(plan([{ ...PARTS.fast.usual }]), state)[0]!.now?.part !== "fast";
    rows.forEach(({ now, planned }) => {
      if (!now) return;
      expect(intensityOf(now)).toBeLessThanOrEqual(intensityOf(planned));
      if (fastClosed) expect(intensityOf(now)).toBe(50);
    });
  }
});
