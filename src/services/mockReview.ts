import type { Lighter, ReviewServices, WeekReview } from "./reviewTypes";

/** Gives what the test says, and drops what was answered until it is taken back. */
export function mockReview(review: WeekReview | null = null): ReviewServices {
  let shown = review;
  let waiting: Lighter | null = null;
  const undoTo = (before: WeekReview | null) => async () => {
    shown = before;
    waiting = null;
  };
  return {
    read: async () => shown,
    take: async (item) => {
      const before = shown;
      if (shown?.kind === "changes") {
        const items = shown.items.filter(({ key }) => key !== item.key);
        shown = items.length > 0 ? { kind: "changes", items } : null;
      }
      return { undo: undoTo(before) };
    },
    makeLighter: async ({ routineId, name, sets, of }) => {
      const before = shown;
      shown = null;
      waiting = { routineId, name, sets, of };
      return { undo: undoTo(before) };
    },
    lighter: async () => waiting,
    dropLighter: async () => {
      waiting = null;
    },
    close: async () => {
      shown = null;
    },
  };
}
