import { useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import type { Muscle } from "../catalog/types";
import { setsPerMuscle } from "../core/volume";
import { addLog } from "../log";
import type { ExerciseServices } from "../services/exercisesTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";

type Done = { key: string; sets: number };

/** A muscle with at least half as many sets as the one with the most is a main one. */
async function levelsOf(exercises: ExerciseServices, done: Done[]): Promise<BodyLevels> {
  const items = await Promise.all(
    done.map(async ({ key, sets }) => ({ muscles: await exercises.muscles(key), sets })),
  );
  const total = Object.entries(setsPerMuscle(items)) as [Muscle, number][];
  const most = Math.max(0, ...total.map(([, sets]) => sets));
  return Object.fromEntries(
    total.map(([muscle, sets]) => [muscle, sets >= most / 2 ? "main" : "helping"]),
  );
}

export function FinishMuscles({ done }: { done: Done[] }) {
  const { colors } = useTheme();
  const { exercises } = useServices();
  const [levels, setLevels] = useState<BodyLevels>();
  const asked = JSON.stringify(done);
  useEffect(() => {
    levelsOf(exercises, JSON.parse(asked) as Done[]).then(setLevels, (error: unknown) =>
      addLog(`[Lifting] Could not show the muscles: ${error}`, "ERROR"),
    );
  }, [exercises, asked]);
  if (!levels) return null;
  return (
    <>
      <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
        Muscles you worked
      </Text>
      <BodyMap levels={levels} />
    </>
  );
}

const styles = StyleSheet.create({
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
});
