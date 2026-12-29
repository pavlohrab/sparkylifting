/** From a machine to Start: the machines, the page of one, its workouts and programs. */
import { type RouteProp, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useEffectEvent, useState } from "react";
import { BackHandler } from "react-native";
import type { LiftingStackParamList } from "../../navigation";
import { useTaps } from "../../screens/ChangeSheets";
import { StartSheets, useStart } from "../../screens/TrainWorkout";
import { Screen } from "../../ui/Screen";
import type { Machine } from "../core";
import { AllWorkouts, MachinePage, Machines } from "./Machines";
import { EmptyStart } from "./EmptyStart";
import { ProgramPage, Programs } from "./Programs";

type View =
  | { at: "empty" }
  | { at: "machines" }
  | { at: "machine"; machine: Machine; id?: string }
  | { at: "all"; machine: Machine }
  | { at: "programs"; machine: Machine }
  | { at: "program"; machine: Machine; id: string };

export function Cardio() {
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const params = useRoute<RouteProp<LiftingStackParamList, "Cardio">>().params;
  const machine = params?.machine;
  const starting = useStart();
  const { isTooSoon, wait } = useTaps();
  // With a machine it opens there, and Back goes where the person came from
  const [views, setViews] = useState<View[]>([
    params?.empty
      ? { at: "empty" }
      : machine && machine !== "timer"
        ? { at: "machine", machine }
        : { at: "machines" },
  ]);
  const view = views.at(-1)!;
  // The yes to discard holds only until another screen comes over this one
  useEffect(
    () => navigation.addListener("blur", () => navigation.setParams({ instead: undefined })),
    [navigation],
  );

  /** A screen that opened under the finger takes no tap. */
  const go = (next: View[]) => {
    wait();
    setViews(next);
  };
  const open = (next: View) => {
    if (!isTooSoon()) go([...views, next]);
  };
  const back = () => {
    if (views.length === 1) return navigation.goBack();
    // The second of two taps would go back twice
    if (!isTooSoon()) go(views.slice(0, -1));
  };
  const onBack = useEffectEvent(() => {
    if (views.length === 1) return false;
    back();
    return true;
  });
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => onBack());
    return () => listener.remove();
  }, []);

  return (
    <Screen>
      {view.at === "empty" && (
        <EmptyStart
          machine={machine && machine !== "timer" ? machine : null}
          onBack={back}
          onStart={(chosen) => {
            if (isTooSoon()) return;
            wait();
            void starting.startCardio({ empty: chosen }, "Cardio", true, params?.instead);
          }}
        />
      )}
      {view.at === "machines" && (
        <Machines onBack={back} onMachine={(machine) => open({ at: "machine", machine })} />
      )}
      {view.at === "machine" && (
        <MachinePage
          key={view.id ?? view.machine}
          machine={view.machine}
          id={view.id}
          onBack={back}
          onStart={(what, name) => {
            if (isTooSoon()) return;
            wait();
            void starting.startCardio(what, name, true);
          }}
          onSave={(workout) =>
            navigation.navigate("CardioRoutine", {
              machine: view.machine,
              ...(workout && { workout }),
            })
          }
          onPrograms={() => open({ at: "programs", machine: view.machine })}
          onAll={() => open({ at: "all", machine: view.machine })}
        />
      )}
      {view.at === "all" && (
        <AllWorkouts
          machine={view.machine}
          onBack={back}
          onWorkout={(id) => open({ at: "machine", machine: view.machine, id })}
        />
      )}
      {view.at === "programs" && (
        <Programs
          machine={view.machine}
          onBack={back}
          onProgram={(id) => open({ at: "program", machine: view.machine, id })}
        />
      )}
      {view.at === "program" && (
        <ProgramPage
          key={view.id}
          id={view.id}
          onBack={back}
          onUsed={() => go([...views.slice(0, -3), { at: "machine", machine: view.machine }])}
        />
      )}
      <StartSheets starting={starting} onOther={() => navigation.navigate("Ready")} />
    </Screen>
  );
}
