import type { HevyServices } from "./hevyTypes";

/** No file is ever chosen. */
export const mockHevy = (): HevyServices => ({
  pick: async () => null,
  look: async () => {
    throw new Error("No file");
  },
  bring: async () => ({ undo: async () => {} }),
});
