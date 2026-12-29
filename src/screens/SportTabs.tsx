/** Lifting, Pool and Cardio. The last choice is kept. */
import { useEffect, useState } from "react";
import { CARDIO } from "../cardio/switch";
import { addLog } from "../log";
import type { Sport } from "../services/settingsTypes";
import { useServices } from "../services/types";
import { Choice } from "./ChooseMuscles";

/** `first` opens in place of the kept one, which is read again when `again` changes. */
export function useSport(
  swimming: boolean,
  first?: Sport,
  again?: boolean,
): [Sport, (next: Sport) => void] {
  const { settings } = useServices();
  const [chosen, setChosen] = useState<Sport | null>(first ?? null);
  useEffect(() => {
    settings.training().then(
      ({ sport }) => setChosen((now) => first ?? sport ?? now),
      (error: unknown) => addLog(`[Lifting] Could not read the last tab: ${error}`, "ERROR"),
    );
  }, [settings, first, again]);
  const sport = chosen ?? "Lifting";
  const isShut = (sport === "Pool" && !swimming) || (sport === "Cardio" && !CARDIO);
  const choose = (next: Sport) => {
    setChosen(next);
    settings
      .setTraining({ sport: next })
      .catch((error: unknown) => addLog(`[Lifting] Could not save the tab: ${error}`, "ERROR"));
  };
  return [isShut ? "Lifting" : sport, choose];
}

export function SportTabs(p: { swimming: boolean; sport: Sport; onChoose: (next: Sport) => void }) {
  const names: Sport[] = [
    "Lifting",
    ...(p.swimming ? (["Pool"] as const) : []),
    ...(CARDIO ? (["Cardio"] as const) : []),
  ];
  return names.length > 1 ? <Choice names={names} chosen={p.sport} onChoose={p.onChoose} /> : null;
}
