import { useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { worked } from "../core/saved";
import { addLog } from "../log";
import type { ExerciseServices } from "../services/exercisesTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";

type Done = { key: string; sets: number };

/** Which muscle is a main one is `worked`, as on Saved. */
async function levelsOf(exercises: ExerciseServices, done: Done[]): Promise<BodyLevels> {
  return worked(
    await Promise.all(
      done.map(async ({ key, sets }) => ({ muscles: await exercises.muscles(key), sets })),
    ),
  );
}

export function FinishMuscles({ done }: { done: Done[] }) {
  const { exercises } = useServices();
  const [levels, setLevels] = useState<BodyLevels>();
  const asked = JSON.stringify(done);
  useEffect(() => {
    levelsOf(exercises, JSON.parse(asked) as Done[]).then(setLevels, (error: unknown) =>
      addLog(`[Lifting] Could not show the muscles: ${error}`, "ERROR"),
    );
  }, [exercises, asked]);
  return levels ? <MusclesWorked levels={levels} /> : null;
}

export function MusclesWorked({ levels }: { levels: BodyLevels }) {
  const { colors } = useTheme();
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
