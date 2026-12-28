import type { SyncServices, SyncStatus } from "./syncTypes";

/** One status that stays, and no sync. */
export function mockSync(start: Partial<SyncStatus> = {}): SyncServices {
  const status: SyncStatus = { state: "off", sent: 0, total: 0, ...start };
  return {
    now: async () => {},
    status: () => status,
    onChange: () => () => {},
  };
}
