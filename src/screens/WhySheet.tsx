import { StyleSheet, Text } from "react-native";
import { isHelp } from "../core/assisted";
import type { RoutineExercise } from "../core/routineTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Sheet } from "../ui/Sheet";

const PROGRAM: Record<NonNullable<RoutineExercise["program"]>["kind"], string> = {
  t1: "If you get every rep, the weight goes up. If you miss one, you keep the weight and do more sets of fewer reps: 5 × 3, then 6 × 2, then 10 × 1. After that you start again a little lighter.",
  t2: "If you get every rep, the weight goes up. If you miss one, you go from sets of 10 to 8 and then 6. After that you start again at 10 with more weight.",
  t3: "You keep the weight until the last set reaches 25 reps.",
  w531: "Your training weight is 90% of what we think you can lift once. The three main sets are a part of it and get heavier each week. After the round it goes up a little.",
};

const OPEN_SET: Partial<Record<NonNullable<RoutineExercise["program"]>["kind"], string>> = {
  t1: "On the last set do as many as you can, and stop when you could do one or two more.",
  t3: "On the last set do as many as you can, up to 25.",
  w531: "On the third set do as many reps as you can, and stop when you could do one or two more.",
};

/** For a set with "or more", when the program has nothing else to say. */
export const openSetHint = (e: RoutineExercise | undefined): string =>
  (e?.program && OPEN_SET[e.program.kind]) ?? "";

function howItWorks(e: RoutineExercise): string {
  if (e.program) return PROGRAM[e.program.kind];
  const stays = "If you don’t finish every set, the target stays the same.";
  if (e.stepKg > 0) {
    const goes = isHelp(e.catalogId) ? "help goes down" : "weight goes up";
    const [first, unit] = e.timed
      ? [`You hold a little longer until every set reaches ${e.repsMax} seconds.`, "time goes"]
      : [`You add reps until every set reaches ${e.repsMax}.`, "reps go"];
    return `${first} Then the ${goes} by ${e.stepKg} kg and the ${unit} back to ${e.repsMin}. ${stays}`;
  }
  const more = e.timed
    ? `You hold a little longer until every set reaches ${e.repsMax} seconds.`
    : `You add reps until every set reaches ${e.repsMax}.`;
  return `${more} Then you try a harder version. ${stays}`;
}

export type Why = { exercise: RoutineExercise; reason: string };

export function WhySheet({ why, onClose }: { why: Why | null; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Sheet title="Why this target" open={why !== null} onClose={onClose}>
      {why && (
        <>
          <Text style={[styles.text, { color: colors.ink }]}>{why.reason}</Text>
          <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
            How it works
          </Text>
          <Text style={[styles.text, { color: colors.ink }]}>{howItWorks(why.exercise)}</Text>
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  head: { fontFamily: FONT.bold, fontSize: SIZE.h3, marginTop: 18, marginBottom: 4 },
});
