import type { CardioRoutine } from "../core/routineTypes";
import { createContext, useContext } from "react";
import type { BackupServices } from "./backupTypes";
import type { HevyServices } from "./hevyTypes";
import type { BodyServices } from "./bodyTypes";
import type { AppCardio } from "./cardioApp";
import type { ConnectionServices } from "./connectionTypes";
import type { ExerciseServices } from "./exercisesTypes";
import type { HealthServices } from "./healthTypes";
import type { HistoryServices } from "./historyTypes";
import type { PlanServices } from "./planTypes";
import type { ProgramServices } from "./programsTypes";
import type { ReminderServices } from "./remindersTypes";
import type { ReviewServices } from "./reviewTypes";
import type { RoutineServices } from "./routinesTypes";
import type { SettingsServices } from "./settingsTypes";
import type { SwimServices } from "./swimsTypes";
import type { SyncServices } from "./syncTypes";
import type { WorkoutServices } from "./workoutTypes";

/** All that the screens can ask for, one key for each domain. */
export interface LiftingServices {
  backup: BackupServices;
  hevy: HevyServices;
  body: BodyServices;
  cardio: AppCardio;
  connection: ConnectionServices;
  exercises: ExerciseServices;
  health: HealthServices;
  history: HistoryServices;
  plan: PlanServices;
  programs: ProgramServices;
  reminders: ReminderServices;
  review: ReviewServices;
  routines: RoutineServices;
  cardioRoutines: RoutineServices<CardioRoutine>;
  settings: SettingsServices;
  swims: SwimServices;
  sync: SyncServices;
  workout: WorkoutServices;
}

export const ServicesContext = createContext<LiftingServices | null>(null);

export function useServices(): LiftingServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("Lifting services are missing");
  return services;
}
