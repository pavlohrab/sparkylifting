import { useEffect, useState } from "react";
import type { RunView } from "../cardio/services/types";
import { CARDIO } from "../cardio/switch";
import { addLog } from "../log";
import { useServices } from "../services/types";

/**
 * The running cardio workout. With `clock` it is read again every second while its clock runs, which
 * draws the caller again each time. A large screen leaves it off.
 */
export function useCardioRun(clock = true): RunView | null {
  const { cardio } = useServices();
  const [view, setView] = useState<RunView | null>(null);
  const ticks = clock && view !== null && !view.paused && !view.over;
  useEffect(() => {
    if (!CARDIO) return;
    let on = true;
    const read = () =>
      void cardio.running().then(
        (next) => on && setView(next),
        (error: unknown) => addLog(`[Lifting] Could not read the cardio: ${error}`, "ERROR"),
      );
    read();
    const stop = cardio.onChange(read);
    const timer = ticks ? setInterval(read, 1000) : undefined;
    return () => {
      on = false;
      stop();
      clearInterval(timer);
    };
  }, [cardio, ticks]);
  return view;
}
