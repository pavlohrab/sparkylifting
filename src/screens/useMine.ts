import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useState } from "react";
import type { OwnExercise } from "../core/routineTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";

export type Mine = { own: OwnExercise[]; favorites: string[] };

const NOTHING: Mine = { own: [], favorites: [] };

/**
 * Own exercises and favorites, read again each time the screen comes to the front. It keeps the
 * same object when nothing changed, so that the list isn't searched and scrolled again.
 */
export function useMine(): Mine & { reload: () => Promise<void> } {
  const { exercises } = useServices();
  const [mine, setMine] = useState(NOTHING);
  const reload = useCallback(async () => {
    try {
      const [own, favorites] = await Promise.all([exercises.own(), exercises.favorites()]);
      setMine((old) =>
        JSON.stringify([old.own, old.favorites]) === JSON.stringify([own, favorites])
          ? old
          : { own, favorites },
      );
    } catch (error) {
      addLog(`[Lifting] Own exercises can't be read: ${String(error)}`, "ERROR");
    }
  }, [exercises]);
  useEffect(() => exercises.onOwnChange(() => void reload()), [exercises, reload]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return { ...mine, reload };
}
