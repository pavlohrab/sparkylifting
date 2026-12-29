/** The Strength part of Progress: how each muscle got on, and its exercises in a sheet. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import type { Best, Lifted, MuscleRow } from "../core/muscleStrength";
import { isSaidEach } from "../core/volume";
import { addLog } from "../log";
import type { Strength as Read } from "../services/historyTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { NotOpened } from "../ui/NotOpened";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { NewBests } from "./NewBests";
import { NewExercises } from "./NewExercises";

/** Less up or down than this says nothing. */
const SAME = 5;

function setText({ key, help }: Lifted, { kg, reps, seconds, missing }: Best): string {
  const amount = reps ? `${reps}` : `${seconds} s`;
  const each = isSaidEach(key) ? " each" : "";
  let text = reps ? `${reps} ${reps === 1 ? "rep" : "reps"}` : amount;
  if (help && !missing) text = `${kg ? `${kg} kg help` : "No help"} × ${amount}`;
  else if (kg && !missing) text = `${kg} kg${each} × ${amount}`;
  // No-break spaces, so that a set stays on one line
  return text.replaceAll(" ", "\u00a0");
}

/** Where it started and where it is, said once when that is the same. */
function setsOf(lifted: Lifted): string[] {
  const texts = [lifted.first, lifted.now].flatMap((set) => (set ? [setText(lifted, set)] : []));
  return texts[0] === texts[1] ? [texts[0]!] : texts;
}

function changeText(percent: number | null): string {
  if (percent === null) return "";
  if (Math.abs(percent) < SAME) return "Same";
  return `${percent > 0 ? "+" : ""}${Math.round(percent)}%`;
}

export function Strength() {
  const { colors } = useTheme();
  const { history } = useServices();
  const [read, setRead] = useState<Read | null>(null);
  const [isUnread, setUnread] = useState(false);
  const [open, setOpen] = useState<MuscleRow | null>(null);
  // The same list while the sheet stays, so that the new exercises are worked out once
  const done = useMemo(() => open?.exercises.map(({ key }) => key) ?? [], [open]);
  const load = useCallback(() => {
    history.strength(momentOf(new Date()).day).then(setRead, (error: unknown) => {
      addLog(`[Lifting] Could not read the strength: ${String(error)}`, "ERROR");
      setUnread(true);
    });
  }, [history]);
  useFocusEffect(load);
  if (!read) {
    return isUnread ? <NotOpened text="Your workouts couldn’t be opened." again={load} /> : null;
  }
  const { rows, others, lifted, bests } = read;
  return (
    <>
      <NewBests bests={bests} />
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Your strength
      </Text>
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        {!lifted
          ? "Your strength shows here after your first workout."
          : rows.length || others.length
            ? "Last 3 months"
            : "Nothing in the last 3 months."}
      </Text>
      {rows.map((row) => (
        <Muscle key={row.muscle} row={row} onPress={() => setOpen(row)} />
      ))}
      {others.length > 0 && (
        <>
          <Text accessibilityRole="header" style={[styles.others, { color: colors.ink }]}>
            Other exercises
          </Text>
          {others.map((one) => (
            <Exercise key={one.key} one={one} />
          ))}
        </>
      )}
      <Sheet title={open?.muscle ?? ""} open={open !== null} onClose={() => setOpen(null)}>
        {open?.exercises.map((one) => (
          <Exercise key={one.key} one={one} />
        ))}
        {open && <NewExercises muscle={open.muscle} done={done} onOpen={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function Muscle({ row, onPress }: { row: MuscleRow; onPress: () => void }) {
  const { colors } = useTheme();
  const { muscle, main } = row;
  const change = changeText(row.percent);
  const set = setText(main, main.now);
  return (
    <Press
      label={[muscle, change, main.name, set].filter(Boolean).join(", ")}
      onPress={onPress}
      scale={0.98}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <View style={styles.grow}>
        <View style={styles.top}>
          <Text style={[styles.muscle, { color: colors.ink }]}>{muscle}</Text>
          {change !== "" && <Text style={[styles.muscle, { color: colors.ink }]}>{change}</Text>}
        </View>
        <Text style={[styles.sub, { color: colors.ink2 }]}>
          {main.name} <Text style={[styles.set, { color: colors.ink }]}>{set}</Text>
        </Text>
      </View>
      <Icon name="chevron-right" />
    </Press>
  );
}

function Exercise({ one }: { one: Lifted }) {
  const { colors } = useTheme();
  const sets = setsOf(one);
  return (
    <View
      accessible
      // A screen reader doesn't say the arrow
      accessibilityLabel={`${one.name}, ${sets.join(" to ")}`}
      style={[styles.exercise, { borderColor: colors.line }]}
    >
      <Text style={[styles.sub, { color: colors.ink2 }]}>{one.name}</Text>
      <Text style={[styles.set, { color: colors.ink }]}>{sets.join(" → ")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  others: { marginTop: 24, marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.h3 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  grow: { flex: 1, gap: 2 },
  // The change goes under the name when large text leaves no room beside it
  top: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12 },
  muscle: { fontFamily: FONT.bold, fontSize: SIZE.h3 },
  exercise: { gap: 2, paddingVertical: 10, borderBottomWidth: 1 },
  set: { fontFamily: FONT.bold, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
