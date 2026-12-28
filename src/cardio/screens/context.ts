import { createContext, useContext } from "react";
import type { CardioServices } from "../services/types";

export const CardioContext = createContext<CardioServices | null>(null);

export function useCardio(): CardioServices {
  const cardio = useContext(CardioContext);
  if (!cardio) throw new Error("Cardio services are missing");
  return cardio;
}
