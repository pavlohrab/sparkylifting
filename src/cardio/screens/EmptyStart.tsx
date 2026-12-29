/** An empty workout: choose the machine and start. */
import { useState } from "react";
import { View } from "react-native";
import { CardioList } from "../../screens/CardioList";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import type { Machine } from "../core";
import { Page } from "./parts";

export function EmptyStart(p: {
  machine: Machine | null;
  onBack: () => void;
  onStart: (machine: Machine) => void;
}) {
  const [machine, setMachine] = useState(p.machine);
  return (
    <>
      <BackBar title="Cardio" onBack={p.onBack} />
      <Page
        foot={
          <Button
            kind="main"
            label="Start"
            disabled={!machine}
            onPress={() => machine && p.onStart(machine)}
          />
        }
      >
        <View>
          <CardioList chosen={machine} onChoose={setMachine} />
        </View>
      </Page>
    </>
  );
}
