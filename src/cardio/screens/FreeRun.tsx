/** What an empty workout shows while it runs or is paused: the clock, the numbers and the parts. */
import { useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { FONT, SIZE, useTheme } from "../../theme";
import { Button } from "../../ui/Button";
import { Action } from "../../screens/BuilderEdit";
import { Sheet } from "../../ui/Sheet";
import { SheetInput } from "../../ui/SheetInput";
import { Stepper } from "../../ui/Stepper";
import type { Machine } from "../core";
import type { Numbers, RunStep, RunView } from "../services/types";
import { MachineChips } from "./MachineChips";
import { clockText, machineName } from "./words";

type Field = {
  key: keyof Numbers;
  label: string;
  unit?: string;
  step: number;
  /** Where the first step goes from "Not set". */
  from: number;
  min: number;
  max: number;
};

const speed = (from: number): Field => ({
  ...{ key: "speed", label: "Speed", unit: "km/h", step: 0.5, min: 0.5, max: 25 },
  from,
});
const incline: Field = {
  ...{ key: "inc", label: "Incline", unit: "%", step: 0.5, from: 1, min: 0, max: 30 },
};
const level = (label: string): Field => ({
  key: "level",
  label,
  step: 1,
  from: 5,
  min: 1,
  max: 40,
});

const FIELDS: Record<Machine, Field[]> = {
  tread: [speed(5), incline],
  run: [speed(8)],
  ellip: [level("Level")],
  row: [level("Resistance")],
  bike: [level("Level")],
  climb: [level("Level")],
};

type Change = number | ((old: number | undefined) => number);

export function FreeRun(p: {
  run: RunView;
  onSet: (key: keyof Numbers, value: Change, part: number) => void;
  onRemove: (part: RunStep) => void;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { step, running } = p.run;
  const machine = step.machine!;
  const waiting = running.steps.slice(running.steps.indexOf(step) + 1).filter((s) => !s.same);
  const ink = { color: colors.ink };
  /* where a pain or an injury made the part lighter, the belt stays flat */
  const isLighter = running.eased || step.effort < 3;
  const fields = FIELDS[machine].filter((f) => !(isLighter && f.key === "inc"));
  return (
    <>
      <Text style={[styles.title, ink]}>
        {[
          machineName(machine),
          p.run.parts > 1 && `part ${p.run.part} of ${p.run.parts}`,
          p.run.paused && "paused",
        ]
          .filter(Boolean)
          .join(", ")}
      </Text>
      <View accessible>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1}
          style={[styles.clock, { fontSize: Math.min(110, width * 0.27) }, ink]}
        >
          {clockText(step.open ? Math.floor(p.run.spent) : p.run.left)}
        </Text>
        {!step.open && <Text style={[styles.title, { color: colors.ink2 }]}>left</Text>}
      </View>
      {fields.map((f) => {
        const value = step.set?.[f.key];
        const { part } = p.run;
        // From the number as it is by then, so that two quick taps count twice
        const move = (by: number) =>
          p.onSet(
            f.key,
            (old) =>
              old === undefined
                ? f.from
                : Math.min(f.max, Math.max(f.min, Math.round((old + by) * 10) / 10)),
            part,
          );
        return (
          <Stepper
            key={`${part} ${f.key}`}
            label={f.label}
            value={value === undefined ? "Not set" : `${value}`}
            unit={value === undefined ? undefined : f.unit}
            min={f.min}
            max={f.max}
            onLess={value === undefined || value <= f.min ? null : () => move(-f.step)}
            onMore={value !== undefined && value >= f.max ? null : () => move(f.step)}
            onType={(typed) => p.onSet(f.key, typed, part)}
          />
        );
      })}
      {waiting.map((s, i) => (
        <View key={s.id ?? i} style={styles.waiting}>
          <Text style={[styles.name, ink]}>
            {`${i === 0 ? "Next: " : ""}${machineName(s.machine!)}`}
            {s.open ? "" : `, ${Math.round(s.sec / 60)} min`}
          </Text>
          <Action
            label="Remove"
            spoken={`Remove ${machineName(s.machine!)}`}
            onPress={() => p.onRemove(s)}
            danger
          />
        </View>
      ))}
    </>
  );
}

/** "Add part", and "Next part" where one waits. */
export function PartButtons(p: {
  run: RunView;
  onAdd: (machine: Machine, minutes: number | null) => void;
  onNext: () => void;
}) {
  const [isAdding, setAdding] = useState(false);
  const [machine, setMachine] = useState<Machine>("tread");
  const [minutes, setMinutes] = useState("");
  const { step, running } = p.run;
  const typed = Number(minutes.trim().replace(",", "."));
  const length = minutes.trim() ? typed : null;
  const isRight = length === null || (length >= 1 && length <= 600);
  const hasNext = running.steps.slice(running.steps.indexOf(step) + 1).some((s) => !s.same);
  return (
    <>
      <View style={styles.duo}>
        <View style={styles.half}>
          <Button
            kind="soft"
            icon="plus"
            label="Add part"
            onPress={() => {
              setMachine(step.machine!);
              setMinutes("");
              setAdding(true);
            }}
          />
        </View>
        {hasNext && (
          <View style={styles.half}>
            <Button kind="soft" label="Next part" onPress={p.onNext} />
          </View>
        )}
      </View>
      <Sheet
        title="Add part"
        open={isAdding}
        onClose={() => setAdding(false)}
        footer={
          <Button
            kind="main"
            label="Add"
            disabled={!isRight}
            onPress={() => {
              setAdding(false);
              p.onAdd(machine, length);
            }}
          />
        }
      >
        <MachineChips chosen={machine} onChoose={setMachine} />
        <SheetInput
          label="Minutes (optional)"
          value={minutes}
          onChangeText={setMinutes}
          inputMode="numeric"
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  title: { textAlign: "center", fontFamily: FONT.bold, fontSize: SIZE.text },
  clock: { textAlign: "center", fontFamily: FONT.bold, fontVariant: ["tabular-nums"] },
  waiting: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.text },
  duo: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
});
