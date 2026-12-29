/** One past cardio workout: its minutes, and how to correct or delete one of ours. */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "../../log";
import { dayText } from "../../screens/pastWords";
import { useServices } from "../../services/types";
import { FONT, SIZE, useTheme } from "../../theme";
import { Button } from "../../ui/Button";
import { Sheet } from "../../ui/Sheet";
import { SheetInput } from "../../ui/SheetInput";
import { useToast } from "../../ui/Toast";
import type { Record_, Undo } from "../services/types";
import { Shape } from "./parts";
import { PartTime } from "./PartTime";
import { numbersText } from "./words";

/** More minutes than this are a slip, such as 4500 for 45. */
const MOST = 600;

type Shown = "show" | "delete" | "change";

/** `onDone` also after an Undo, so that the list is read again. */
export function CardioSheet(p: { uid: string; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const { cardio } = useServices();
  const { show } = useToast();
  const [entry, setEntry] = useState<Record_ | null>(null);
  const [view, setView] = useState<Shown>("show");
  const [minutes, setMinutes] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const busy = useRef(false);
  const failed = useEffectEvent((error: unknown) => {
    addLog(`[Cardio] Could not read: ${error}`, "ERROR");
    show("The workout couldn’t be opened. Try again.");
    // Closed, so that a tap on the same workout reads it again
    p.onClose();
  });
  useEffect(() => {
    cardio
      .get(p.uid)
      .then((found) => (found ? setEntry(found) : failed(`no workout ${p.uid}`)), failed);
  }, [cardio, p.uid]);
  if (!entry) return null;

  async function run(act: () => Promise<Undo>, said: string, failed: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      const { undo } = await act();
      p.onClose();
      p.onDone();
      show(said, {
        undo: () =>
          void undo().then(p.onDone, (error: unknown) => {
            addLog(`[Cardio] Could not undo: ${error}`, "ERROR");
            show("That couldn’t be undone. Check the workout in the list.");
          }),
      });
    } catch (error) {
      addLog(`[Cardio] Could not change ${p.uid}: ${error}`, "ERROR");
      setFailure(failed);
    } finally {
      busy.current = false;
    }
  }
  const typed = Number(minutes.trim().replace(",", "."));
  const done = Math.max(1, Math.round(entry.done / 60));
  const open = (next: Shown) => {
    setFailure(null);
    setMinutes(String(done));
    setView(next);
  };

  // The safe button stands where the button before it was
  const footer = {
    show: (
      <View style={styles.buttons}>
        <View style={styles.half}>
          <Button kind="danger" label="Delete workout" onPress={() => open("delete")} />
        </View>
        <View style={styles.half}>
          <Button kind="soft" label="Change minutes" onPress={() => open("change")} />
        </View>
      </View>
    ),
    delete: (
      <View style={styles.buttons}>
        <View style={styles.half}>
          <Button kind="soft" label="Keep it" onPress={() => open("show")} />
        </View>
        <View style={styles.half}>
          <Button
            kind="danger"
            label="Delete workout"
            onPress={() =>
              void run(
                () => cardio.remove(p.uid),
                "Workout deleted",
                "The workout couldn’t be deleted. Try again.",
              )
            }
          />
        </View>
      </View>
    ),
    change: (
      <View style={styles.buttons}>
        <View style={styles.half}>
          <Button kind="soft" label="Cancel" tall onPress={() => open("show")} />
        </View>
        <View style={styles.half}>
          <Button
            kind="main"
            label="Save changes"
            disabled={!(typed >= 1 && typed <= MOST) || typed === done}
            onPress={() =>
              void run(
                () => cardio.setMinutes(p.uid, typed),
                "Workout changed",
                "The change couldn’t be saved. Try again.",
              )
            }
          />
        </View>
      </View>
    ),
  }[view];
  // Says why it has no Change and no Delete
  const from = `${entry.km ? `, ${entry.km} km` : ""}${entry.watch ? ", from SparkyFitness" : ""}`;
  const title = { show: entry.name, delete: "Delete this workout?", change: "Change minutes" }[
    view
  ];

  return (
    <Sheet title={title} open onClose={p.onClose} footer={entry.watch ? undefined : footer}>
      {failure && <Text style={[styles.text, { color: colors.redInk }]}>{failure}</Text>}
      {view === "change" ? (
        <SheetInput label="Minutes" value={minutes} onChangeText={setMinutes} inputMode="numeric" />
      ) : (
        <>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {view === "delete"
              ? `${entry.name}, ${dayText(entry.date)}`
              : `${dayText(entry.date)}, ${done} min${from}`}
          </Text>
          {view === "show" &&
            !entry.watch &&
            entry.kind !== "timer" &&
            (entry.free ? (
              entry.steps.map((s, i) => <PartTime key={i} name={numbersText(s)} sec={s.sec} />)
            ) : (
              <Shape steps={entry.steps} />
            ))}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  half: { flexGrow: 1, flexBasis: 130 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
