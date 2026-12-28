import type { LinkingOptions } from "@react-navigation/native";

export type LiftingStackParamList = {
  Tabs: undefined;
  Welcome: undefined;
  Workout: undefined;
  Finish: undefined;
  Saved: undefined;
  Exercise: { id: string };
  License: { title: string; text: string };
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
