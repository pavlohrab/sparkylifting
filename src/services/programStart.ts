/** The row that begins a lift. Apart, so that `livePlan` needs none of the rules of the targets. */
import { startState } from "../core/programs";
import type { ProgramStart } from "../core/programs";
import type { ProgramLift } from "../core/routineTypes";
import type { Change } from "./store/storeTypes";

export const idOf = (routineId: string, key: string): string => `${routineId}:${key}`;

/** The row that begins a lift in its program. Throws without a best of five that it needs. */
export function startChange(
  routineId: string,
  catalogId: string,
  program: ProgramLift,
  bestFiveKg: number,
): Change {
  // The person chooses the weight of a small lift in its first workout
  const isWeight = bestFiveKg > 0 && Number.isFinite(bestFiveKg);
  if (program.kind !== "t3" && !isWeight) {
    throw new Error(`No best of five for ${catalogId}: ${bestFiveKg}`);
  }
  const value: ProgramStart = {
    start: startState(program, bestFiveKg),
    from: new Date().toISOString(),
  };
  return { kind: "program", id: idOf(routineId, catalogId), value };
}
