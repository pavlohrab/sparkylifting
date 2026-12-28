import { StyleSheet, Text, View } from "react-native";
import type { LiveSet } from "../core/running";
import type { LoggedSet } from "../core/targetTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";

type Props = {
  exercise: string;
  /** The number of the set, or "W" for a warm-up. */
  number: string;
  set: LiveSet;
  /** The set of last time that belongs to it. */
  last: LoggedSet | null;
  timed: boolean;
  weighted: boolean;
  /** The first open set of the workout. */
  next: boolean;
  onTick: () => void;
};

/** One set. The whole height of the row belongs to the tick, so that it is easy to hit. */
export function SetRow({ exercise, number, set, last, timed, weighted, next, onTick }: Props) {
  const { colors, dark } = useTheme();
  const done = set.completedAt !== null;
  const amount = (timed ? set.seconds : set.reps) ?? 0;
  const said = number === "W" ? "warm-up" : `set ${number}`;
  return (
    <View
      testID={`set ${set.id}`}
      style={[styles.row, done && { backgroundColor: colors.greenSoft }]}
    >
      <View style={styles.number}>
        <View style={[styles.badge, next && { backgroundColor: colors.goal }]}>
          <Text
            style={[styles.value, { color: next ? (dark ? colors.bg : colors.ink) : colors.ink }]}
          >
            {number}
          </Text>
        </View>
      </View>
      <Text style={[styles.last, { color: colors.ink2 }]}>{lastSaid(last, timed, weighted)}</Text>
      {weighted && (
        // A weight of 0 isn't known, so its field is empty
        <Text
          accessibilityLabel={set.kg ? `${set.kg} kg` : "Weight not set"}
          style={[styles.field, styles.value, { color: colors.ink }]}
        >
          {set.kg || ""}
        </Text>
      )}
      <Text
        accessibilityLabel={`${amount} ${timed ? "seconds" : "reps"}`}
        style={[styles.field, styles.value, { color: colors.ink }]}
      >
        {amount}
      </Text>
      <Press
        label={`${exercise}, ${said} done`}
        role="checkbox"
        state={{ checked: done }}
        onPress={onTick}
        scale={0.88}
        style={styles.tick}
      >
        <View
          style={[
            styles.circle,
            {
              borderColor: done ? colors.green : colors.soft2,
              backgroundColor: done ? colors.green : colors.bg,
            },
          ]}
        >
          <Icon name="check" color={done ? colors.onAction : colors.ink2} />
        </View>
      </Press>
    </View>
  );
}

function lastSaid(last: LoggedSet | null, timed: boolean, weighted: boolean): string {
  if (!last) return "None";
  const amount = (timed ? last.seconds : last.reps) ?? 0;
  return weighted && last.kg ? `${last.kg} × ${amount}` : `${amount}`;
}

/** The head of the table has the same columns. */
export const COLUMNS = StyleSheet.create({
  number: { width: 52, alignItems: "center" },
  last: { flex: 1, textAlign: "center" },
  field: { flex: 1, textAlign: "center" },
  tick: { width: 72, minHeight: 56, alignItems: "center", justifyContent: "center" },
});

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", minHeight: 56 },
  number: COLUMNS.number,
  badge: {
    minWidth: 32,
    minHeight: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  last: { ...COLUMNS.last, fontFamily: FONT.medium, fontSize: SIZE.small },
  field: COLUMNS.field,
  value: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  tick: COLUMNS.tick,
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
