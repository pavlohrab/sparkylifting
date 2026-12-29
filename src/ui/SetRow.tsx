import type { ComponentRef, RefObject } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";

/** Which number of a set the number pad types into. A part in the pool has its own. */
export type Field = "kg" | "amount" | "intensity";

/** One number of a row. */
export type RowCell = {
  field: Field;
  value: string;
  said: string;
  /** A grey word for an empty field. */
  hint?: string | undefined;
  /** A guess that nobody lifted yet, so it is pale. */
  guess?: boolean | undefined;
  /** Small under the number, such as the meters of its lengths. */
  under?: string | undefined;
};

type Props = {
  testID: string;
  /** The name of the exercise or part. */
  exercise: string;
  /** The number of the set, or "W" for a warm-up. */
  number: string;
  /** What was done last time. */
  previous: string;
  cells: RowCell[];
  done: boolean;
  /** The first open set of the workout. */
  next: boolean;
  onTick: () => void;
  /** Not for the only set, which goes with its exercise. */
  onNumber?: (() => void) | undefined;
  /** Set when the number pad types into this row. */
  open: { field: Field; text: string | null } | null;
  onCell: (field: Field) => void;
  rowRef: RefObject<ComponentRef<typeof View> | null>;
};

/** One set. The whole height of the row belongs to the tick, so that it is easy to hit. */
export function SetRow(p: Props) {
  const { exercise, number, done, next, onTick, open } = p;
  const { colors, dark } = useTheme();
  const said = number === "W" ? "warm-up" : `set ${number}`;
  const badge = (
    // A new view: Android draws it square when a color appears after the first draw
    <View
      key={String(next)}
      style={[styles.badge, { backgroundColor: next ? colors.goal : "transparent" }]}
    >
      <Text style={[styles.value, { color: next ? (dark ? colors.bg : colors.ink) : colors.ink }]}>
        {number}
      </Text>
    </View>
  );
  return (
    <View
      ref={open ? p.rowRef : undefined}
      collapsable={false}
      testID={p.testID}
      style={[styles.row, done && { backgroundColor: colors.greenSoft }]}
    >
      {p.onNumber ? (
        <Press label={`Options for ${exercise}, ${said}`} onPress={p.onNumber} style={styles.tap}>
          {badge}
        </Press>
      ) : (
        <View style={styles.number}>{badge}</View>
      )}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.6}
        style={[styles.last, { color: colors.ink2 }]}
      >
        {p.previous}
      </Text>
      {p.cells.map((cell) => (
        <Cell
          key={cell.field}
          {...cell}
          where={`${exercise}, ${said}`}
          done={done}
          open={open?.field === cell.field ? open : null}
          onPress={() => p.onCell(cell.field)}
        />
      ))}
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
            !done && styles.empty,
            { backgroundColor: done ? colors.green : colors.soft2 },
          ]}
        >
          <Icon name="check" color={done ? colors.onAction : colors.ink2} />
        </View>
      </Press>
    </View>
  );
}

/** A tap opens the number pad on it. */
export function Cell(p: {
  value: string;
  /** A grey word for an empty field. */
  hint?: string | undefined;
  guess?: boolean | undefined;
  under?: string | undefined;
  said: string;
  where: string;
  /** The field of an open set is pale, so that it is seen that it can be tapped. */
  done: boolean;
  open: { text: string | null } | null;
  onPress: () => void;
}) {
  const { colors, dark } = useTheme();
  const hint = p.open ? undefined : p.hint;
  const pale = hint || (p.guess && !p.open);
  const ink = p.open && dark ? colors.bg : pale ? colors.ink2 : colors.ink;
  return (
    <View style={styles.field}>
      <Press
        label={`${p.where}, ${p.said}`}
        state={{ selected: p.open !== null }}
        onPress={p.onPress}
        hitSlop={TOUCH_SLOP}
        style={{
          ...styles.cell,
          backgroundColor: p.open ? colors.goal : p.done ? "transparent" : colors.soft,
        }}
      >
        <Text
          accessibilityLabel={p.said}
          // The word isn't a number, so it doesn't look like one
          style={[hint ? styles.hint : styles.value, { color: ink }]}
        >
          {p.open?.text ?? (hint || p.value)}
        </Text>
        {p.under !== undefined && (
          <Text maxFontSizeMultiplier={1.3} style={[styles.under, { color: ink }]}>
            {p.under}
          </Text>
        )}
      </Press>
    </View>
  );
}

/** The head of the table has the same columns. */
export const COLUMNS = StyleSheet.create({
  number: { width: 52, alignItems: "center" },
  last: { flex: 1, textAlign: "center", paddingHorizontal: 2 },
  field: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
  tick: { width: 72, minHeight: 56, alignItems: "center", justifyContent: "center" },
});

const styles = StyleSheet.create({
  // With large text the fields of two rows, or of two columns, don't touch
  row: { flexDirection: "row", alignItems: "center", minHeight: 56, paddingVertical: 2 },
  number: COLUMNS.number,
  tap: { ...COLUMNS.number, minHeight: 56, justifyContent: "center" },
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
    width: "100%",
    maxWidth: 72,
    minHeight: SIZE.touch,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  value: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  hint: { fontFamily: FONT.medium, fontSize: SIZE.small },
  under: { fontFamily: FONT.medium, fontSize: 12 },
  tick: COLUMNS.tick,
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { width: 36, height: 36, borderRadius: 18 },
});
