import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { readHevy } from "../core/hevyCsv";
import { planHevy } from "../core/hevyImport";
import type { OwnExercise } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { HevyServices } from "./hevyTypes";
import type { RoutineServices } from "./routinesTypes";
import type { Change, LocalStore } from "./store/storeTypes";

/** Far more than years of training. A video would fill the memory. */
const MOST_BYTES = 64 * 1024 * 1024;

export function liveHevy(
  store: LocalStore,
  routines: RoutineServices,
  /** Without an account there is nothing to read. */
  ready: HevyServices["ready"] = async () => true,
): HevyServices {
  const look: HevyServices["look"] = async (file) => ({
    file,
    ...planHevy(file, {
      workouts: await store.list<WorkoutRecord>("workout"),
      own: await store.list<OwnExercise>("own-exercise"),
      routines: await routines.list(),
    }),
  });

  /** Takes back the rows that are still as we wrote them. */
  async function takeBack(written: Change[]): Promise<void> {
    for (;;) {
      const rows = await Promise.all(written.map(({ kind, id }) => store.row(kind, id)));
      const gone = written.flatMap(({ kind, id }, i): Change[] =>
        rows[i]?.change === 1 ? [{ kind, id, value: null, ifChange: 1 }] : [],
      );
      if (await store.write(gone)) return;
    }
  }

  return {
    pick: async () => {
      // Of any type, because a cloud drive often doesn't say that it is CSV
      const { assets } = await getDocumentAsync({ type: "*/*" });
      const chosen = assets?.[0];
      if (!chosen) return null;
      const file = new File(chosen.uri);
      try {
        if (file.size > MOST_BYTES) return { problem: "This file is too big to be from Hevy." };
        return readHevy(await file.text());
      } finally {
        file.delete();
      }
    },
    ready,
    look,
    bring: async (preview, names) => {
      // As it is now, because a sync may have brought some in since the page was shown
      const plan = await look(preview.file);
      const made = plan.made.filter((r) => names.includes(r.name));
      const idOf = new Map(made.map((r) => [r.name.trim().toLowerCase(), r.id]));
      const written: Change[] = [
        ...plan.own.map((value): Change => ({ kind: "own-exercise", id: value.id, value })),
        ...plan.workouts.map((w): Change => ({
          kind: "workout",
          id: w.id,
          value: { ...w, routineId: idOf.get(w.name.trim().toLowerCase()) ?? null },
        })),
      ].map((change) => ({ ...change, ifChange: 0 }));
      if (!(await store.write(written))) throw new Error("The import didn't fit");
      const undo = async () => {
        for (const { id } of made) await routines.remove(id);
        await takeBack(written);
      };
      try {
        for (const routine of made) await routines.save(routine);
      } catch (error) {
        await undo();
        throw error;
      }
      return { undo };
    },
  };
}
