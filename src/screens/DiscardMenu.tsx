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

export function setsLost({ exercises }: LiveSession): string {
  const ticked = exercises.flatMap((e) => e.sets).filter((set) => set.completedAt !== null).length;
  if (ticked === 0) return "You haven’t ticked any sets.";
  return ticked === 1
    ? "You ticked 1 set. It won’t be saved."
    : `You ticked ${ticked} sets. They won’t be saved.`;
}

export function partsLost(ticked: number, isSwum = ticked > 0): string {
  if (ticked === 0 && isSwum) return "What you swam won’t be saved.";
  if (ticked === 0) return "You haven’t ticked any parts.";
  return ticked === 1
    ? "You ticked 1 part. It won’t be saved."
    : `You ticked ${ticked} parts. They won’t be saved.`;
}

export type Discard = { lost: string; discard: () => Promise<void>; onGone: () => void };

/** The one question before a workout is thrown away. */
export function DiscardAsk(p: Discard & { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { show } = useToast();
  const discard = async () => {
    p.onClose();
    try {
      await p.discard();
      p.onGone();
    } catch (error) {
      addLog(`[Lifting] Could not discard the workout: ${error}`, "ERROR");
      show("The workout couldn’t be discarded. Try again.");
    }
  };
  return (
    <Sheet title="Discard this workout?" open={p.open} onClose={p.onClose}>
      <View style={styles.ask}>
        <Text style={[styles.lost, { color: colors.ink2 }]}>{p.lost}</Text>
        <Button kind="danger" label="Discard workout" onPress={() => void discard()} />
        <Button kind="soft" label="Keep going" onPress={p.onClose} />
      </View>
    </Sheet>
  );
}

/** The menu of the running workout. */
export function DiscardMenu(
  p: ({ session: LiveSession } | { name: string; lost: string; discard: () => Promise<void> }) & {
    onGone: () => void;
  },
) {
  const { workout } = useServices();
  const [open, setOpen] = useState<"menu" | "ask" | null>(null);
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
      <DiscardAsk
        open={open === "ask"}
        onClose={() => setOpen(null)}
        lost={"session" in p ? setsLost(p.session) : p.lost}
        discard={"session" in p ? () => workout.discard() : p.discard}
        onGone={p.onGone}
      />
    </>
  );
}

const styles = StyleSheet.create({
  dots: { width: SIZE.button, height: SIZE.button, alignItems: "center", justifyContent: "center" },
  ask: { gap: 10 },
  lost: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
