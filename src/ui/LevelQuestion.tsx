/** The question about your level and its five answers, the same wherever it is asked. */
import { StyleSheet, View } from "react-native";
import type { SwimLevel } from "../core/poolParts";
import { Chip } from "./Chip";

export const LEVEL_QUESTION = "How far can you swim without stopping?";

export const LEVEL_NAMES: Record<SwimLevel, string> = {
  25: "25 m",
  50: "50 m",
  100: "100 m",
  200: "200 m",
  400: "400 m or more",
};

const LEVELS: SwimLevel[] = [25, 50, 100, 200, 400];

export function LevelAnswers(p: { level: SwimLevel | null; onChoose: (level: SwimLevel) => void }) {
  return (
    <View style={styles.chips}>
      {LEVELS.map((level) => (
        <Chip
          key={level}
          label={LEVEL_NAMES[level]}
          on={p.level === level}
          onPress={() => p.onChoose(level)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
