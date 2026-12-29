/** The top of Finish: what was done, and how long it took. */
import { StyleSheet, Text } from "react-native";
import { summaryOf } from "../core/saved";
import { recordNow } from "../services/finishRecord";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { DoneCard } from "../ui/DoneCard";
import { doneSets } from "./FinishNext";
import { useSecondsSince } from "./useRunning";
import { clock, notTicked } from "./words";

export function FinishTop({ running }: { running: Running }) {
  const { colors } = useTheme();
  const { session } = running;
  const seconds = useSecondsSince(session.startedAt);
  const done = session.exercises.filter((e) => doneSets(e).length > 0);
  const sets = done.reduce((sum, e) => sum + doneSets(e).length, 0);
  const open = session.exercises.flatMap((e) => e.sets).filter((s) => !s.warmup).length - sets;
  // The same number as on Saved
  const { value, unit } = summaryOf(recordNow(running), "").big;
  const stats = [
    { name: "Time", value: clock(seconds) },
    ...(unit === "kg lifted" ? [{ name: "Sets", value: String(sets) }] : []),
    { name: "Exercises", value: String(done.length) },
  ];
  return (
    <>
      <DoneCard value={value.toLocaleString("en")} unit={unit} stats={stats} />
      {open > 0 && (
        <Text style={[styles.text, { color: colors.ink2 }]}>{notTicked(open, "set")}</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
