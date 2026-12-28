import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { SlideInDown, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Press } from "./Press";

export type Key = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "del";

/** The most that a weight, reps or seconds can be. */
export const MOST = 1000;

/** The number after a key. `null` for one that isn't typed yet. A key that doesn't fit does nothing. */
export function typed(text: string | null, key: Key, stored: string): string {
  if (key === "del") return (text ?? stored).slice(0, -1);
  const from = text ?? "";
  if (key === ".") return from.includes(".") ? from : `${from || "0"}.`;
  const next = from === "0" ? key : from + key;
  return Number(next) <= MOST && !/\.\d{3}/.test(next) ? next : from;
}

type Props = {
  /** "Weight, set 1" */
  title: string;
  /** Without it, the point can't be typed. */
  decimal: boolean;
  nextLabel: string;
  onKey: (key: Key) => void;
  onStep: (direction: 1 | -1) => void;
  onNext: () => void;
  onHide: () => void;
  /** A question about the set, above the keys. */
  above?: ReactNode;
};

type Cap = { label: string; key?: Key; step?: 1 | -1; icon?: IconName };

const digit = (key: Key): Cap => ({ label: key, key });

const ROWS: Cap[][] = [
  [digit("1"), digit("2"), digit("3"), { label: "Less", step: -1, icon: "minus" }],
  [digit("4"), digit("5"), digit("6"), { label: "More", step: 1, icon: "plus" }],
  [digit("7"), digit("8"), digit("9"), { label: "Delete", key: "del", icon: "delete" }],
];
const POINT: Cap = { label: "Decimal point", key: "." };

/** Our own number keys, big enough for one tired hand. */
export function NumberPad(p: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const cap = ({ label, key, step, icon }: Cap) => {
    const off = key === "." && !p.decimal;
    return (
      <View key={label} style={styles.place}>
        <Press
          label={label}
          disabled={off}
          onPress={() => (key ? p.onKey(key) : p.onStep(step!))}
          style={{ ...styles.key, backgroundColor: colors.bg, opacity: off ? 0.35 : 1 }}
          scale={0.92}
        >
          {icon ? (
            <Icon name={icon} />
          ) : (
            <Text maxFontSizeMultiplier={1.3} style={[styles.digit, { color: colors.ink }]}>
              {key}
            </Text>
          )}
        </Press>
      </View>
    );
  };
  return (
    <Animated.View
      entering={reduced ? undefined : SlideInDown.duration(200)}
      style={[styles.pad, { backgroundColor: colors.soft, paddingBottom: insets.bottom + 12 }]}
    >
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.ink }]}>{p.title}</Text>
        <Press label="Hide" onPress={p.onHide} style={styles.hide}>
          <Text style={[styles.hideText, { color: colors.ink }]}>Hide</Text>
        </Press>
      </View>
      {p.above}
      {ROWS.map((row) => (
        <View key={row[0]!.label} style={styles.row}>
          {row.map(cap)}
        </View>
      ))}
      <View style={styles.row}>
        {cap(POINT)}
        {cap(digit("0"))}
        <View style={styles.wide}>
          <Press
            label={p.nextLabel}
            onPress={p.onNext}
            style={{ ...styles.key, backgroundColor: colors.action }}
          >
            <Text maxFontSizeMultiplier={1.3} style={[styles.next, { color: colors.onAction }]}>
              {p.nextLabel}
            </Text>
          </Press>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pad: { gap: 7, paddingTop: 6, paddingHorizontal: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.text },
  hide: {
    minWidth: SIZE.button,
    minHeight: SIZE.button,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  hideText: { fontFamily: FONT.bold, fontSize: SIZE.text, textDecorationLine: "underline" },
  row: { flexDirection: "row", gap: 7 },
  place: { flex: 1 },
  wide: { flex: 2 },
  key: { minHeight: SIZE.button, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  digit: { fontFamily: FONT.semibold, fontSize: 20 },
  next: { fontFamily: FONT.bold, fontSize: SIZE.text },
});
