import { setsFor, startState } from "../core/programs";
import type { ProgramServices } from "./programsTypes";

/** Every program lift is at its first workout, from five reps at 100 kg. */
export function mockPrograms(overrides: Partial<ProgramServices> = {}): ProgramServices {
  return {
    start: async () => {},
    started: async () => true,
    target: async (_, e) => {
      if (!e.program) throw new Error(`${e.name} has no program`);
      const sets = setsFor(e.program, startState(e.program, 100)).map(({ kg, reps, orMore }) => ({
        ...{ kg, reps, seconds: null },
        ...(orMore && { orMore: true as const }),
      }));
      return { sets, last: [], why: "", from: "program" };
    },
    ...overrides,
  };
}
