import { dayBefore } from "../core/body";
import type { HistoryServices, RecentSets } from "./historyTypes";

export function mockHistory(start: RecentSets[] = []): HistoryServices {
  const all = structuredClone(start);
  return {
    lastSets: async () => [],
    recentSets: async (days, today) => {
      const from = dayBefore(today, days - 1);
      return structuredClone(all.filter(({ date }) => date >= from && date <= today));
    },
  };
}
