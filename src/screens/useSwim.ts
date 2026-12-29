import { useIsFocused } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { momentOf } from "../core/body";
import type { SwimCard } from "../core/swimCards";
import type { Swimmer } from "../core/swimNow";
import { addLog } from "../log";
import { useServices } from "../services/types";

/**
 * The cards of the running swim as they are today, read again at each change, each time the screen
 * or the app comes to the front, and when the day changes. What the body says can change elsewhere,
 * so none are kept behind another screen.
 */
export function useSwim(): {
  cards: SwimCard[] | null;
  /** From the same moment as the cards. */
  swimmer: Swimmer | null;
  failed: boolean;
  again: () => void;
} {
  const { swims, workout } = useServices();
  const focused = useIsFocused();
  type Read = { cards: SwimCard[]; swimmer: Swimmer };
  const [read, setRead] = useState<Read | "failed" | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!focused) return;
    let last = 0;
    let day = "";
    const update = () => {
      const now = ++last;
      const today = momentOf(new Date()).day;
      day = today;
      // With a lift, or nothing, running, the body isn't read
      const readNow = async () => {
        const cards = await swims.running(today);
        return cards && { cards, swimmer: await swims.swimmer(today) };
      };
      readNow().then(
        (next) => {
          if (now === last) setRead(next);
        },
        (error: unknown) => {
          addLog(`[Lifting] Could not read the swim: ${error}`, "ERROR");
          if (now === last) setRead("failed");
        },
      );
    };
    update();
    const stop = workout.onChange(update);
    // A phone that wakes doesn't focus the screen again, and the swim keeps it awake over midnight
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") update();
    });
    const night = setInterval(() => {
      if (momentOf(new Date()).day !== day) update();
    }, 10_000);
    return () => {
      last = -1;
      stop();
      front.remove();
      clearInterval(night);
      setRead(null);
    };
  }, [focused, swims, workout, tries]);
  const { cards, swimmer } = (read !== "failed" && read) || { cards: null, swimmer: null };
  return { cards, swimmer, failed: read === "failed", again: () => setTries(tries + 1) };
}

/** A part counts as done once all its repeats are. */
export const allDone = ({ ticked, of }: SwimCard): boolean => ticked > 0 && ticked >= of;

/** "2 of 4 parts" once one is ticked, and "4 parts planned" before. */
export function partsText(cards: SwimCard[]): string {
  const all = cards.filter((card) => card.of > 0 && (card.ticked > 0 || !card.closed)).length;
  const ticked = cards.filter((card) => card.ticked > 0).length;
  if (!all && !ticked) return "No parts yet";
  if (ticked) return `${cards.filter(allDone).length} of ${all} parts`;
  return `${all} planned`;
}
