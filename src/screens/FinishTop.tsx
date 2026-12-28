/** The top of Finish: what was done, and how long it took. */
import { StyleSheet, Text, View } from "react-native";
import { byId } from "../catalog/types";
import { gearOf } from "../core/gear";
import { summaryOf } from "../core/saved";
import { recordNow } from "../services/finishRecord";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Gear } from "../ui/Gear";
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
  const gear = [...new Set(done.map((e) => byId(e.key)).flatMap((e) => (e ? gearOf(e) : null)))];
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
      <View style={styles.gear}>
        {gear.map((kind) => kind && <Gear key={kind} kind={kind} large />)}
      </View>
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
  gear: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center" },
  big: { alignItems: "center" },
  number: { fontFamily: FONT.bold, fontSize: SIZE.h2 * 2 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text, textAlign: "center" },
});
