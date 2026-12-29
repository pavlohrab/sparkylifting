/** The running workout and its Finish. */
import { StackActions, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useRef, useState } from "react";
import { kcalText } from "../../core/poolCalories";
import { longDay } from "../../core/saved";
import type { LiftingStackParamList } from "../../navigation";
import { Screen } from "../../ui/Screen";
import type { Record_ } from "../services/types";
import { FinishCardio } from "./Finish";
import { Running } from "./Running";
import { machineName } from "./words";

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
            : [{ label: "Machine", value: machineName(entry.machine) }]),
          ...(kcal > 0 ? [{ label: "Calories", value: kcalText(kcal) }] : []),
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
