import type { HevyServices } from "./hevyTypes";

/** No file is ever chosen. */
export const mockHevy = (): HevyServices => ({
  pick: async () => null,
  ready: async () => true,
  look: async () => {
    throw new Error("No file");
  },
  bring: async () => ({ undo: async () => {} }),
});
