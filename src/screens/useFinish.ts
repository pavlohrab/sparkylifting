/** What the Finish screens of all sports share: keeping what was said, and saving once. */
import { StackActions, useNavigation, usePreventRemove } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { addLog } from "../log";
import { saidAtFinish } from "../services/finishRecord";
import { useServices } from "../services/types";
import type { SaidAtFinish } from "../services/workoutTypes";

/** It is outside the hook, because the React compiler can't compile a `try` in it. */
async function tryTo(save: () => Promise<unknown>): Promise<boolean> {
  try {
    await save();
    return true;
  } catch (error) {
    addLog(`[Lifting] Could not save the workout: ${error}`, "ERROR");
    return false;
  }
}

export function useFinish() {
  const { workout } = useServices();
  const navigation = useNavigation();
  const [state, setState] = useState<"asking" | "saving" | "saved" | "failed">("asking");
  const saving = useRef(false);
  usePreventRemove(state === "saving", () => {});
  useEffect(() => {
    if (state === "saved") navigation.dispatch(StackActions.replace("Saved"));
  }, [state, navigation]);
  return {
    state,
    // Not awaited, because a tap shows at once
    say: (part: Partial<SaidAtFinish>) =>
      void workout.change((r) => ({ ...r, atFinish: { ...saidAtFinish(r), ...part } })),
    save: async (finish: () => Promise<unknown>) => {
      if (saving.current) return;
      saving.current = true;
      setState("saving");
      const ok = await tryTo(finish);
      saving.current = ok;
      setState(ok ? "saved" : "failed");
    },
  };
}
