import type { LinkingOptions } from "@react-navigation/native";
import type { SessionMachine } from "./cardio/core";
import type { Muscle } from "./catalog/types";
import type { SavedSummary } from "./core/saved";
import type { Machine } from "./cardio/core/types";
import type { Sport } from "./services/settingsTypes";
import type { PoolRoutine, Routine, RoutineExercise } from "./core/routineTypes";

export type LiftingStackParamList = {
  /** `added`: the first exercise of an empty workout, from ChooseExercise, used once. */
  Tabs: { added?: RoutineExercise[] } | undefined;
  Welcome: undefined;
  Connect: undefined;
  /** `added`: what ChooseExercise brings back, used once. */
  Workout: { added?: RoutineExercise[] } | undefined;
  /** The running swim. */
  Swim: undefined;
  Finish: undefined;
  /** `summary`: of a cardio workout. Without it the workout that was just finished. */
  Saved: { summary?: SavedSummary } | undefined;
  Exercise: { id: string };
  /**
   * `start`: a routine that isn't saved yet. `note`: which muscles got no exercise there. `added`:
   * what ChooseExercise brings back, used once.
   */
  Builder:
    { routineId?: string; start?: Routine; note?: string; added?: RoutineExercise[] } | undefined;
  PoolRoutine: { routineId?: string; sport: PoolRoutine["sport"]; start?: PoolRoutine };
  /** `one`: a tap chooses, for a swap. `has`: catalog and own ids that are in the routine. */
  ChooseExercise: { returnTo: "Builder" | "Workout" | "Tabs"; one?: boolean; has?: string[] };
  License: { title: string; text: string };
  /** `id`: one ready plan. */
  Plans: { id?: string } | undefined;
  /** The ready-made routines. Without `tab` they open on the last one. */
  Ready: { tab?: Sport } | undefined;
  ImportPlan: undefined;
  ImportHevy: undefined;
  YourBody: undefined;
  /** The page of one machine of cardio. */
  CardioRoutine: { routineId?: string; machine?: Machine; workout?: string };
  /** `empty`: no plan, the clock counts up. */
  /** `instead` is the running workout that the empty one may replace. */
  Cardio: { machine?: SessionMachine; empty?: true; instead?: string | undefined } | undefined;
  /** The running cardio workout. */
  CardioRun: undefined;
};

export type LiftingTabParamList = {
  Train: undefined;
  /** `muscle`: the list opens with this filter, used once. */
  Exercises: { muscle?: Muscle | undefined } | undefined;
  Progress: undefined;
  Settings: undefined;
};

/** The workout notification opens sparkylifting://workout, with the tabs under it. */
export const LINKING: LinkingOptions<LiftingStackParamList> = {
  prefixes: ["sparkylifting://"],
  config: { initialRouteName: "Tabs", screens: { Workout: "workout", CardioRun: "cardio" } },
};
