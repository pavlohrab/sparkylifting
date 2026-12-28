/** Cardio from the machine to Saved. It opens on the running workout when there is one. */
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useEffectEvent, useState } from "react";
import { BackHandler } from "react-native";
import { addLog } from "../../log";
import type { LiftingStackParamList } from "../../navigation";
import { useTaps } from "../../screens/ChangeSheets";
import { Screen } from "../../ui/Screen";
import { useToast } from "../../ui/Toast";
import type { Machine } from "../core";
import type { Record_, StartWhat } from "../services/types";
import { useCardio } from "./context";
import { FinishCardio } from "./Finish";
import { AllWorkouts, MachinePage, Machines } from "./Machines";
import { ProgramPage, Programs } from "./Programs";
import { Running } from "./Running";
import { machineName, today } from "./words";

export type View =
  | { at: "machines" }
  | { at: "machine"; machine: Machine; id?: string }
  | { at: "all"; machine: Machine }
  | { at: "programs"; machine: Machine }
  | { at: "program"; machine: Machine; id: string }
  | { at: "running" }
  | { at: "finish" };

export function Cardio() {
  const cardio = useCardio();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const [views, setViews] = useState<View[] | null>(null);
  const view = views?.at(-1);

  useEffect(() => {
    cardio.running().then(
      (run) => setViews([{ at: "machines" }, ...(run ? [{ at: "running" } as const] : [])]),
      (error: unknown) => {
        addLog(`[Cardio] Could not read the running workout: ${error}`, "ERROR");
        setViews([{ at: "machines" }]);
      },
    );
  }, [cardio]);

  /** A screen that opened under the finger takes no tap. */
  const go = (next: View[]) => {
    wait();
    setViews(next);
  };
  const open = (next: View) => {
    if (!isTooSoon()) go([...(views ?? []), next]);
  };
  const back = () => {
    // A running workout goes on when its screen is left
    if (!views || views.length === 1 || view?.at === "running" || view?.at === "finish")
      return navigation.goBack();
    // The second of two taps would go back twice
    if (!isTooSoon()) go(views.slice(0, -1));
  };
  const onBack = useEffectEvent(() => {
    if (!views || views.length === 1) return false;
    back();
    return true;
  });
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => onBack());
    return () => listener.remove();
  }, []);

  const start = async (what: StartWhat) => {
    if (isTooSoon()) return;
    wait();
    try {
      const result = await cardio.start(what, today());
      if (result.state === "started") return go([{ at: "machines" }, { at: "running" }]);
      if (result.state === "running") {
        if (await cardio.running()) return go([{ at: "machines" }, { at: "running" }]);
        return show(`${result.name} is still running`);
      }
      show(result.state === "closed" ? result.line : "Not open yet");
    } catch (error) {
      addLog(`[Cardio] Could not start: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    }
  };

  const saved = (entry: Record_) =>
    navigation.replace("Saved", {
      summary: {
        sessionId: entry.uid,
        sport: "cardio",
        name: entry.name,
        date: entry.date,
        big: { value: Math.round(entry.done / 60), unit: "minutes" },
        facts:
          entry.kind === "timer" ? [] : [{ label: "Machine", value: machineName(entry.machine) }],
        equipment: [],
        parts: [],
        next: "",
      },
    });

  return (
    <Screen>
      {view?.at === "machines" && (
        <Machines onBack={back} onMachine={(machine) => open({ at: "machine", machine })} />
      )}
      {view?.at === "machine" && (
        <MachinePage
          key={view.id ?? view.machine}
          machine={view.machine}
          id={view.id}
          onBack={back}
          onStart={(what) => void start(what)}
          onPrograms={() => open({ at: "programs", machine: view.machine })}
          onAll={() => open({ at: "all", machine: view.machine })}
        />
      )}
      {view?.at === "all" && (
        <AllWorkouts
          machine={view.machine}
          onBack={back}
          onWorkout={(id) => open({ at: "machine", machine: view.machine, id })}
        />
      )}
      {view?.at === "programs" && (
        <Programs
          machine={view.machine}
          onBack={back}
          onProgram={(id) => open({ at: "program", machine: view.machine, id })}
        />
      )}
      {view?.at === "program" && (
        <ProgramPage
          key={view.id}
          id={view.id}
          onBack={back}
          onUsed={() => go([{ at: "machines" }, { at: "machine", machine: view.machine }])}
        />
      )}
      {view?.at === "running" && (
        <Running
          onLeave={back}
          onFinish={() => go([{ at: "machines" }, { at: "finish" }])}
          onGone={() => go([{ at: "machines" }])}
        />
      )}
      {view?.at === "finish" && (
        <FinishCardio
          onBack={() => go([{ at: "machines" }, { at: "running" }])}
          onGone={() => go([{ at: "machines" }])}
          onSaved={saved}
        />
      )}
    </Screen>
  );
}
