/** The top of Finish: what was done, and how long it took. */
import { StyleSheet, Text, View } from "react-native";
import { summaryOf } from "../core/saved";
import { recordNow } from "../services/finishRecord";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { doneSets } from "./FinishNext";
import { useSecondsSince } from "./useRunning";
import { clock, counted } from "./words";

export function FinishTop({ running }: { running: Running }) {
  const { colors } = useTheme();
  const { session } = running;
  const seconds = useSecondsSince(session.startedAt);
  const done = session.exercises.filter((e) => doneSets(e).length > 0);
  const sets = done.reduce((sum, e) => sum + doneSets(e).length, 0);
  const open = session.exercises.flatMap((e) => e.sets).filter((s) => !s.warmup).length - sets;
  // The same number as on Saved
  const { value, unit } = summaryOf(recordNow(running), "").big;
  const counts = [
    `Time ${clock(seconds)}`,
    ...(unit === "kg lifted" ? [counted(sets, "set")] : []),
    counted(done.length, "exercise"),
  ];
  const soft = [styles.text, { color: colors.ink2 }];
  return (
    <>
      <View accessible style={styles.big}>
        <Text style={[styles.number, { color: colors.ink }]}>{value.toLocaleString("en")}</Text>
        <Text style={soft}>{unit}</Text>
      </View>
      <Text style={soft}>{counts.join(", ")}</Text>
      {open > 0 && (
        <Text style={soft}>
          {`${counted(open, "set")} ${open === 1 ? "isn’t" : "aren’t"} ticked and won’t be saved.`}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  big: { alignItems: "center" },
  number: { fontFamily: FONT.bold, fontSize: SIZE.h2 * 2 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text, textAlign: "center" },
});
