/** What a program asks before it starts: the most that you can lift for five reps. */
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { keyOf } from "../core/dayPlan";
import type { Routine, RoutineExercise } from "../core/routineTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { Stepper } from "../ui/Stepper";
import { useToast } from "../ui/Toast";
import { takeTyped } from "../ui/typing";
import { Cell } from "./BuilderEdit";

const EMPTY_BAR_KG = 20;
const MOST_KG = 500;
const STEP_KG = 2.5;

type Lift = { id: string; name: string };

/** Each program lift once, without the small ones, which get their weight in their first workout. */
export function liftsToAsk(routines: Routine[]): Lift[] {
  const found = new Map<string, string>();
  for (const routine of routines) {
    if (routine.sport !== "lift") continue;
    for (const exercise of routine.exercises) {
      const { name, program } = exercise;
      const id = keyOf(exercise);
      if (id && program && program.kind !== "t3") found.set(id, name);
    }
  }
  return [...found].map(([id, name]) => ({ id, name }));
}

export function StartWeights(p: {
  open: boolean;
  lifts: Lift[];
  /** The text of the button that starts. */
  button: string;
  onClose: () => void;
  onUse: (bestFiveKg: Record<string, number>) => void;
}) {
  const { colors } = useTheme();
  const { history } = useServices();
  const [done, setDone] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState<Record<string, number>>({});
  // A number that is still typed comes in before it is drawn
  const latest = useRef(typed);

  useEffect(() => {
    history.bestOfFive(momentOf(new Date()).day).then(setDone, (error: unknown) => {
      addLog(`[Lifting] Could not read the best sets: ${error}`, "ERROR");
    });
  }, [history]);

  const kgOf = (id: string, own = typed) => own[id] ?? Math.max(EMPTY_BAR_KG, done[id] ?? 0);
  const set = (id: string, kg: number) => {
    latest.current = { ...latest.current, [id]: kg };
    setTyped(latest.current);
  };
  const use = () => {
    takeTyped();
    p.onUse(Object.fromEntries(p.lifts.map(({ id }) => [id, kgOf(id, latest.current)])));
  };

  return (
    <Sheet
      title="What can you lift 5 times?"
      open={p.open}
      onClose={p.onClose}
      footer={
        <View style={styles.footer}>
          <Button kind="main" label={p.button} onPress={use} />
          <Button kind="soft" label="Back" onPress={p.onClose} />
        </View>
      }
    >
      <Text style={[styles.text, { color: colors.ink2 }]}>
        Set the most you can lift for 5 good reps. The lowest is 20 kg, the empty bar. Your starting
        weights will feel light.
      </Text>
      {p.lifts.map(({ id, name }) => {
        const kg = kgOf(id);
        const to = (next: number) => set(id, Math.min(MOST_KG, Math.max(EMPTY_BAR_KG, next)));
        return (
          <View key={id} style={styles.lift}>
            <Stepper
              label={name}
              value={`${kg}`}
              unit="kg"
              min={EMPTY_BAR_KG}
              max={MOST_KG}
              onType={to}
              onLess={kg > EMPTY_BAR_KG ? () => to(kgOf(id, latest.current) - STEP_KG) : null}
              onMore={kg < MOST_KG ? () => to(kgOf(id, latest.current) + STEP_KG) : null}
            />
          </View>
        );
      })}
    </Sheet>
  );
}

/** In the builder, for a copy of a routine or one from a file, whose lifts have no start. */
export function StartProgram({
  routineId,
  exercise,
}: {
  routineId: string;
  exercise: RoutineExercise;
}) {
  const { programs } = useServices();
  const { show } = useToast();
  const [waiting, setWaiting] = useState(false);
  const [asking, setAsking] = useState(false);
  const busy = useRef(false);
  const { name, program } = exercise;
  const id = keyOf(exercise);

  useEffect(() => {
    programs.started(routineId, id).then(
      (isStarted) => setWaiting(!isStarted),
      (error: unknown) => addLog(`[Lifting] Could not read the program: ${error}`, "ERROR"),
    );
  }, [programs, routineId, id]);

  const start = async (kg: number) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await programs.start(routineId, id, kg);
      setAsking(false);
      setWaiting(false);
      show(`${name} has started its program.`);
    } catch (error) {
      addLog(`[Lifting] Could not start the program: ${error}`, "ERROR");
      show("The program couldn’t be started. Try again.");
    }
    busy.current = false;
  };

  if (!program) return null;
  return (
    <>
      {waiting && (
        <Cell>
          <Button
            kind="soft"
            label="Start the program"
            onPress={() => (program.kind === "t3" ? void start(0) : setAsking(true))}
          />
        </Cell>
      )}
      <StartWeights
        open={asking}
        lifts={liftsToAsk([
          { id: routineId, name, folder: null, sport: "lift", exercises: [exercise] },
        ])}
        button="Start the program"
        onClose={() => setAsking(false)}
        onUse={(best) => void start(best[id] ?? 0)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  footer: { gap: 8 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text, marginBottom: 4 },
  lift: { marginTop: 12 },
});
