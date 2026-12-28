/** The running workout and its Finish. */
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useRef, useState } from "react";
import type { LiftingStackParamList } from "../../navigation";
import { Screen } from "../../ui/Screen";
import type { Record_ } from "../services/types";
import { FinishCardio, NOTHING_SAID } from "./Finish";
import { Running } from "./Running";
import { machineName } from "./words";

export function CardioRun() {
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const [isFinishing, setFinishing] = useState(false);
  const [said, setSaid] = useState(NOTHING_SAID);
  const left = useRef(false);
  /** Once: the menu and the clock both see that the workout is gone. */
  const leave = () => {
    if (left.current) return;
    left.current = true;
    navigation.goBack();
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
      {isFinishing ? (
        <FinishCardio
          said={said}
          onSaid={setSaid}
          onBack={() => setFinishing(false)}
          onGone={leave}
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
