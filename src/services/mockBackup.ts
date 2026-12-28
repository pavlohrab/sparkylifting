import type { Backup, BackupServices } from "./backupTypes";

/** `picked`: what the person chooses. `saved` and `broughtBack` count and keep what was asked. */
export function mockBackup(picked: Awaited<ReturnType<BackupServices["pick"]>> = null) {
  const done: { saved: number; broughtBack: Backup[] } = { saved: 0, broughtBack: [] };
  const services: BackupServices = {
    save: async () => {
      done.saved += 1;
    },
    pick: async () => picked,
    bringBack: async (backup) => {
      done.broughtBack.push(backup);
    },
  };
  return { ...services, done };
}
