import { getDocumentAsync } from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { momentOf } from "../core/body";
import type { BackupServices } from "./backupTypes";
import { savedServer } from "./liveConnection";
import { readBackup, replaceAll, writeBackup } from "./store/backup";
import { openDb } from "./store/openFile";
import type { LocalStore } from "./store/storeTypes";

/** Far more than years of training. A video would fill the memory. */
const MOST_BYTES = 64 * 1024 * 1024;

/** A copy is only here until the next one, because the other app may still be reading it. */
const folder = () => new Directory(Paths.cache, "copies");

/** `openAgain` makes every screen new, on a store that has read the file again. */
export function liveBackup(
  store: LocalStore,
  openAgain: () => Promise<void>,
  getDb: typeof openDb = openDb,
): BackupServices {
  return {
    save: async () => {
      const text = await writeBackup(store, await savedServer());
      const copies = folder();
      if (copies.exists) copies.delete();
      copies.create();
      const file = new File(copies, `sparkylifting-${momentOf(new Date()).day}.json`);
      file.create();
      file.write(text);
      await shareAsync(file.uri, { mimeType: "application/json" });
    },
    pick: async () => {
      // Of any type, because a cloud drive often doesn't say that it is JSON.
      const { assets } = await getDocumentAsync({ type: "*/*" });
      const chosen = assets?.[0];
      if (!chosen) return null;
      const file = new File(chosen.uri);
      try {
        return file.size > MOST_BYTES ? { problem: "broken" } : readBackup(await file.text());
      } finally {
        file.delete();
      }
    },
    bringBack: async (backup) => {
      try {
        await replaceAll(await getDb(), backup);
      } finally {
        // Also after an error, because it may still be saved.
        await openAgain();
      }
    },
  };
}
