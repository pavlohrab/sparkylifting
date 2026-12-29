/** The running workout and its Finish. */
import { StackActions, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useRef, useState } from "react";
import { kcalText } from "../../core/poolCalories";
import { longDay } from "../../core/saved";
import type { LiftingStackParamList } from "../../navigation";
import { Screen } from "../../ui/Screen";
import type { Part } from "../services/free";
import type { Record_, SavedCardio } from "../services/types";
import { FinishCardio } from "./Finish";
import { Running } from "./Running";
import { clockText, machineName } from "./words";

/** The machines in their order with the time on each. A changed speed is no new one. */
function onMachines(steps: SavedCardio["steps"]): Part[] {
  const out: Part[] = [];
  for (const { machine, sec } of steps) {
    const last = out.at(-1);
    if (last && last.machine === machine) last.sec += sec;
    else if (machine) out.push({ machine, sec });
  }
  return out;
}

export function CardioRun() {
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const [isFinishing, setFinishing] = useState(false);
  const left = useRef(false);
  /** Once: the menu and the clock both see that the workout is gone. */
  const once = (go: () => void) => () => {
    if (left.current) return;
    left.current = true;
    go();
  };
  const leave = once(navigation.goBack);
  /** As after a lift: not to the screen that it was started from. */
  const toTrain = once(() => navigation.dispatch(StackActions.popTo("Tabs", { screen: "Train" })));
  const saved = (entry: Record_, kcal: number) => {
    const minutes = Math.round(entry.done / 60);
    const several = entry.kind !== "timer" && entry.free ? onMachines(entry.steps) : [];
    navigation.replace("Saved", {
      summary: {
        sessionId: entry.uid,
        sport: "cardio",
        name: entry.name,
        date: longDay(entry.date),
        big: { value: minutes, unit: minutes === 1 ? "minute" : "minutes" },
        facts: [
          ...(entry.kind === "timer"
            ? []
            : several.length > 1
              ? [{ label: "With", value: `${several.length} parts` }]
              : [{ label: "Machine", value: machineName(entry.machine) }]),
          ...(kcal > 0 ? [{ label: "Calories", value: kcalText(kcal) }] : []),
          ...(several.length > 1
            ? several.map((part) => ({
                label: machineName(part.machine),
                value: clockText(part.sec),
              }))
            : []),
        ],
        parts: [],
        next: "",
      },
    });
  };
  return (
    <Screen top={isFinishing ? "bg" : "now"}>
      {isFinishing ? (
        <FinishCardio
          onBack={() => setFinishing(false)}
          onGone={leave}
          onDiscarded={toTrain}
          onSaved={saved}
        />
      ) : (
        // A workout goes on when its screen is left
        <Running
          onLeave={() => navigation.goBack()}
          onFinish={() => setFinishing(true)}
          onGone={leave}
        />
      )}
    </Screen>
  );
}
