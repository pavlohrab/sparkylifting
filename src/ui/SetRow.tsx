import type { ComponentRef, RefObject } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { LiveSet } from "../core/running";
import type { LoggedSet } from "../core/targetTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";

/** Which number of a set the number pad types into. */
export type Field = "kg" | "amount";

type Props = {
  exercise: string;
  /** The number of the set, or "W" for a warm-up. */
  number: string;
  set: LiveSet;
  /** The set of last time that belongs to it. */
  last: LoggedSet | null;
  timed: boolean;
  /** Do as many reps as you can, and the number is the least. */
  orMore?: boolean;
  weighted: boolean;
  /** The exercise has a weight, and this set has none. */
  noWeight: boolean;
  /** The first open set of the workout. */
  next: boolean;
  onTick: () => void;
  /** Set when the number pad types into this row. */
  open: { field: Field; text: string | null } | null;
  onCell: (field: Field) => void;
  rowRef: RefObject<ComponentRef<typeof View> | null>;
};

/** One set. The whole height of the row belongs to the tick, so that it is easy to hit. */
export function SetRow(p: Props) {
  const { exercise, number, set, last, timed, weighted, next, onTick, open } = p;
  const { colors, dark } = useTheme();
  const done = set.completedAt !== null;
  const amount = timed ? set.seconds : set.reps;
  const unit = `${timed ? "second" : "rep"}${amount === 1 ? "" : "s"}`;
  // What was done is a number of its own
  const more = p.orMore && !done && amount !== null;
  const said = number === "W" ? "warm-up" : `set ${number}`;
  return (
    <View
      ref={open ? p.rowRef : undefined}
      collapsable={false}
      testID={`set ${set.id}`}
      style={[styles.row, done && { backgroundColor: colors.greenSoft }]}
    >
      <View style={styles.number}>
        {/* A new view: Android draws it square when a color appears after the first draw */}
        <View
          key={String(next)}
          style={[styles.badge, { backgroundColor: next ? colors.goal : "transparent" }]}
        >
          <Text
            style={[styles.value, { color: next ? (dark ? colors.bg : colors.ink) : colors.ink }]}
          >
            {number}
          </Text>
        </View>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.6}
        style={[styles.last, { color: colors.ink2 }]}
      >
        {lastSaid(last, timed, weighted)}
      </Text>
      {weighted && (
        <Cell
          // A weight of 0 isn't known, so its field is empty
          value={`${set.kg || ""}`}
          said={set.kg ? `${set.kg} kg` : "Weight not set"}
          // Only after the tick, without a question
          hint={p.noWeight && done ? "kg" : undefined}
          where={`${exercise}, ${said}`}
          open={open?.field === "kg" ? open : null}
          onPress={() => p.onCell("kg")}
        />
      )}
      <Cell
        value={`${amount ?? ""}${more ? "+" : ""}`}
        said={`${amount ?? "no"} ${more ? "or more " : ""}${unit}`}
        where={`${exercise}, ${said}`}
        open={open?.field === "amount" ? open : null}
        onPress={() => p.onCell("amount")}
      />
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

/** A tap opens the number pad on it. */
function Cell(p: {
  value: string;
  /** A grey word for an empty field. */
  hint?: string | undefined;
  said: string;
  where: string;
  open: { text: string | null } | null;
  onPress: () => void;
}) {
  const { colors, dark } = useTheme();
  const hint = p.open ? undefined : p.hint;
  const ink = p.open && dark ? colors.bg : hint ? colors.ink2 : colors.ink;
  return (
    <View style={styles.field}>
      <Press
        label={`${p.where}, ${p.said}`}
        state={{ selected: p.open !== null }}
        onPress={p.onPress}
        style={{ ...styles.cell, backgroundColor: p.open ? colors.goal : "transparent" }}
      >
        <Text
          accessibilityLabel={p.said}
          // The word isn't a number, so it doesn't look like one
          style={[hint ? styles.hint : styles.value, { color: ink }]}
        >
          {p.open?.text ?? (hint || p.value)}
        </Text>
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
  field: { flex: 1, alignItems: "center" },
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
  cell: {
    alignSelf: "stretch",
    minHeight: SIZE.button,
    borderRadius: SIZE.fieldRadius,
    alignItems: "center",
    justifyContent: "center",
  },
  value: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  hint: { fontFamily: FONT.medium, fontSize: SIZE.small },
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
