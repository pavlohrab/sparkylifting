/** Asks for your level before the first swim, and then shows what is inside it. */
import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { SwimLevel } from "../core/poolParts";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { LevelAnswers, LEVEL_QUESTION } from "../ui/LevelQuestion";
import { useToast } from "../ui/Toast";

/** `loading` shows until your level is read. */
export function LevelGate({
  children,
  onChoose,
  loading = null,
}: {
  children: ReactNode;
  onChoose?: () => void;
  loading?: ReactNode;
}) {
  const { colors } = useTheme();
  const { swims } = useServices();
  const { show } = useToast();
  // `undefined` until it is read, so that the question doesn't flash
  const [level, setLevel] = useState<SwimLevel | null | undefined>(undefined);

  useEffect(() => {
    swims.settings().then(
      (read) => setLevel(read.level),
      (error: unknown) => {
        addLog(`[Lifting] Could not read your level: ${error}`, "ERROR");
        setLevel(null);
      },
    );
  }, [swims]);

  const choose = async (next: SwimLevel) => {
    try {
      await swims.set({ level: next });
      setLevel(next);
      onChoose?.();
    } catch (error) {
      addLog(`[Lifting] Could not save your level: ${error}`, "ERROR");
      show("Your level couldn’t be saved. Try again.");
    }
  };

  if (level === undefined) return loading;
  if (level !== null) return <>{children}</>;
  return (
    <View style={styles.all}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        {LEVEL_QUESTION}
      </Text>
      <LevelAnswers level={null} onChoose={(next) => void choose(next)} />
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 8 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
