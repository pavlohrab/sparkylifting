/** The question before a swim is thrown away. */
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { counted } from "./BuilderRow";
import { useTaps } from "./ChangeSheets";

export function DiscardSwim(p: {
  open: boolean;
  /** How many parts are ticked. */
  ticked: number;
  onClose: () => void;
  onGone: () => void;
}) {
  const { colors } = useTheme();
  const { workout } = useServices();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  useEffect(() => {
    if (p.open) wait();
  }, [p.open, wait]);
  const discard = async () => {
    if (isTooSoon()) return;
    p.onClose();
    try {
      await workout.discard();
      p.onGone();
    } catch (error) {
      addLog(`[Lifting] Could not discard the swim: ${error}`, "ERROR");
      show("The swim couldn’t be discarded. Try again.");
    }
  };
  return (
    <Sheet title="Discard this swim?" open={p.open} onClose={p.onClose}>
      <View style={styles.ask}>
        <Text style={[styles.text, { color: colors.ink2 }]}>
          {p.ticked
            ? `You ticked ${counted(p.ticked, "part")}. ${p.ticked === 1 ? "It" : "They"} won’t be saved.`
            : "You haven’t ticked any parts."}
        </Text>
        <Button kind="danger" label="Discard swim" onPress={() => void discard()} />
        <Button kind="soft" label="Keep going" onPress={p.onClose} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  ask: { gap: 10 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
