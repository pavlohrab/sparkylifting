import type { LinkingOptions } from "@react-navigation/native";
import type { Routine, RoutineExercise } from "./core/routineTypes";

export type LiftingStackParamList = {
  Tabs: undefined;
  Welcome: undefined;
  Workout: undefined;
  Finish: undefined;
  Saved: undefined;
  Exercise: { id: string };
  /** `start`: a routine that isn't saved yet. `added`: what ChooseExercise brings back, used once. */
  Builder: { routineId?: string; start?: Routine; added?: RoutineExercise[] } | undefined;
  /** `one`: a tap chooses, for a swap. `has`: catalog and own ids that are in the routine. */
  ChooseExercise: { returnTo: "Builder" | "Workout"; one?: boolean; has?: string[] };
  License: { title: string; text: string };
  /** `start`: a routine that isn't saved yet. `added`: what ChooseExercise brings back, used once. */
  Builder: { routineId?: string; start?: Routine; added?: RoutineExercise[] } | undefined;
  /** `one`: a tap chooses, for a swap. */
  ChooseExercise: { returnTo: "Builder" | "Workout"; one?: boolean; has?: string[] };
};

export type LiftingTabParamList = {
  Train: undefined;
  Exercises: undefined;
  Settings: undefined;
};

/** The workout notification opens sparkylifting://workout, with the tabs under it. */
export const LINKING: LinkingOptions<LiftingStackParamList> = {
  prefixes: ["sparkylifting://"],
  config: { initialRouteName: "Tabs", screens: { Workout: "workout" } },
};
