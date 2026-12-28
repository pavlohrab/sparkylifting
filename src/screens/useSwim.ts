import { useIsFocused } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { momentOf } from "../core/body";
import type { SwimCard } from "../core/swimCards";
import type { Swimmer } from "../core/swimNow";
import { addLog } from "../log";
import { useServices } from "../services/types";

/**
 * The cards of the running swim as they are today, read again at each change and each time the
 * screen comes to the front. What the body says can change elsewhere, so none are kept behind
 * another screen.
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
    const update = () => {
      const now = ++last;
      const today = momentOf(new Date()).day;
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
    return () => {
      last = -1;
      stop();
      setRead(null);
    };
  }, [focused, swims, workout, tries]);
  const { cards, swimmer } = (read !== "failed" && read) || { cards: null, swimmer: null };
  return { cards, swimmer, failed: read === "failed", again: () => setTries(tries + 1) };
}

/** "2 of 4 parts" once one is ticked, and "4 parts planned" before. */
export function partsText(cards: SwimCard[], unit: "parts " | "" = ""): string {
  const all = cards.filter((card) => card.of > 0).length;
  const ticked = cards.filter((card) => card.ticked > 0).length;
  if (ticked) return `${ticked} of ${all} parts`;
  return `${all} ${unit}planned`;
}
