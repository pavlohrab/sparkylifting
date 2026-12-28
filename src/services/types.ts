import { createContext, useContext } from "react";
import type { ExerciseServices } from "./exercisesTypes";
import type { SettingsServices } from "./settingsTypes";

/** All that the screens can ask for, one key for each domain. */
export interface LiftingServices {
  settings: SettingsServices;
  exercises: ExerciseServices;
}

export const ServicesContext = createContext<LiftingServices | null>(null);

export function useServices(): LiftingServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("Lifting services are missing");
  return services;
}
