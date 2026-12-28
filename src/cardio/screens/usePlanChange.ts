/** What changes the plan of cardio: it says so, with an Undo, as for a lifting plan. */
import { addLog } from "../../log";
import { useServices } from "../../services/types";
import { useToast } from "../../ui/Toast";
import { programById } from "../core";
import type { Undo } from "../services/types";

export function usePlanChange() {
  const { cardio } = useServices();
  const { show } = useToast();
  /** `then` doesn't come after an Undo. The pages read again by themselves then. */
  const change = async (work: () => Promise<Undo>, said: string, then: () => unknown) => {
    try {
      const { undo } = await work();
      show(said, {
        undo: () =>
          void undo().catch((error: unknown) => {
            addLog(`[Cardio] Could not bring the plan back: ${error}`, "ERROR");
            show("Your old plan couldn’t be brought back.");
          }),
      });
    } catch (error) {
      addLog(`[Cardio] Could not change the plan: ${error}`, "ERROR");
      show("The plan couldn’t be saved. Try again.");
      return;
    }
    then();
  };
  return {
    follow: (id: string, then: () => unknown) =>
      void change(() => cardio.follow(id), `${programById(id).name} is your plan now.`, then),
    stop: (then: () => unknown) => void change(() => cardio.stopPlan(), "Plan stopped.", then),
  };
}
