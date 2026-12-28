import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { LiveSession } from "../core/running";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";

function lost({ exercises }: LiveSession): string {
  const ticked = exercises.flatMap((e) => e.sets).filter((set) => set.completedAt !== null).length;
  if (ticked === 0) return "You haven’t ticked any sets.";
  return ticked === 1
    ? "You ticked 1 set. It won’t be saved."
    : `You ticked ${ticked} sets. They won’t be saved.`;
}

/** The menu of the workout, with the one question before it is thrown away. */
export function DiscardMenu(
  p: ({ session: LiveSession } | { name: string; lost: string; discard: () => Promise<void> }) & {
    onGone: () => void;
  },
) {
  const { colors } = useTheme();
  const { workout } = useServices();
  const { show } = useToast();
  const [open, setOpen] = useState<"menu" | "ask" | null>(null);
  const discard = async () => {
    setOpen(null);
    try {
      await ("session" in p ? workout.discard() : p.discard());
      p.onGone();
    } catch (error) {
      addLog(`[Lifting] Could not discard the workout: ${error}`, "ERROR");
      show("The workout couldn’t be discarded. Try again.");
    }
  };
  return (
    <>
      <Press label="Workout menu" onPress={() => setOpen("menu")} style={styles.dots}>
        <Icon name="ellipsis" />
      </Press>
      <Sheet
        title={"session" in p ? p.session.name : p.name}
        open={open === "menu"}
        onClose={() => setOpen(null)}
      >
        <Button kind="danger" label="Discard workout" onPress={() => setOpen("ask")} />
      </Sheet>
      <Sheet title="Discard this workout?" open={open === "ask"} onClose={() => setOpen(null)}>
        <View style={styles.ask}>
          <Text style={[styles.lost, { color: colors.ink2 }]}>
            {"session" in p ? lost(p.session) : p.lost}
          </Text>
          <Button kind="danger" label="Discard workout" onPress={() => void discard()} />
          <Button kind="soft" label="Keep going" onPress={() => setOpen(null)} />
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  dots: { width: SIZE.button, height: SIZE.button, alignItems: "center", justifyContent: "center" },
  ask: { gap: 10 },
  lost: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
