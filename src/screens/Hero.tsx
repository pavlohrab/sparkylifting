/** The first card of Train: the workout that comes, with what to load and one big Start. */
import { type ReactNode, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Press } from "../ui/Press";
import { Still } from "./BuilderRow";
import { Art, type HeroArt } from "./HeroArt";
import { LARGE_TEXT } from "./words";

/** So many rows, and Start is still on the screen. */
const SHOWN = 4;

export type HeroRow = { name: string; text: string; catalogId?: string | null };
/** As high as the card with a bar, so nothing below jumps when it comes. */
export const HERO_HEIGHT = 300;

export function Hero(p: {
  title: string;
  /** Without a plan the title is only the name, and the row of the routine says that too. */
  plain: boolean;
  size: string;
  art: HeroArt | null;
  rows: HeroRow[];
  onPress: () => void;
  onStart: (() => void) | undefined;
  /** What the big button says, "Start" without it. */
  go?: string | undefined;
  /** What belongs to Start and stands right under it. */
  under?: ReactNode;
}) {
  const { colors } = useTheme();
  const { title, size, rows } = p;
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, SHOWN);
  const more = rows.length - shown.length;
  const isLarge = useWindowDimensions().fontScale > LARGE_TEXT;
  const listed = shown.map(({ name, text }) => `${name} ${text}`).join(", ");
  const said = `${title}, ${size}`;
  return (
    <View>
      <Press
        label={p.plain ? `Open ${said}` : said}
        onPress={p.onPress}
        scale={0.98}
        style={{ minHeight: 48 }}
      >
        <View style={[styles.top, { backgroundColor: colors.now }]}>
          <View style={styles.head}>
            <Text
              accessibilityRole="header"
              // Larger than this, the name alone pushes Start off the screen
              maxFontSizeMultiplier={1.3}
              style={[styles.title, { color: colors.onNow }]}
            >
              {title}
            </Text>
            <Text style={[styles.sub, { color: colors.onNow2 }]}>{size}</Text>
          </View>
          {p.art && <Art art={p.art} />}
        </View>
      </Press>
      {p.onStart && (
        <View style={styles.start}>
          <Button kind="main" label={p.go ?? "Start"} onPress={p.onStart} />
        </View>
      )}
      {p.under}
      {shown.length > 0 && (
        <Press
          label={`Exercises: ${listed}`}
          onPress={p.onPress}
          scale={0.98}
          style={{ minHeight: 48 }}
        >
          {shown.map(({ name, text, catalogId }, i) => (
            <View key={i} style={styles.exercise}>
              {catalogId !== undefined && (
                <View style={styles.thumb}>
                  <View style={styles.shrunk}>
                    <Still catalogId={catalogId} name={name} />
                  </View>
                </View>
              )}
              {/* In large text the amount stands under the name, clear of the plus */}
              <View testID="words" style={isLarge ? styles.stacked : styles.words}>
                <Text style={[styles.name, !isLarge && styles.grow, { color: colors.ink }]}>
                  {name}
                </Text>
                <Text style={[styles.text, { color: colors.ink2 }]}>{text}</Text>
              </View>
            </View>
          ))}
        </Press>
      )}
      {more > 0 && <Button kind="quiet" label={`and ${more} more`} onPress={() => setAll(true)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    marginHorizontal: -SIZE.gutter,
    paddingHorizontal: SIZE.gutter,
    paddingBottom: 10,
    marginBottom: 6,
    minHeight: HERO_HEIGHT - 100,
    overflow: "hidden",
  },
  head: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: 12,
  },
  title: { flexShrink: 1, fontFamily: FONT.bold, fontSize: 32, letterSpacing: -0.9 },
  exercise: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 54,
    paddingVertical: 6,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 9,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  shrunk: { transform: [{ scale: 40 / 52 }] },
  words: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  stacked: { flex: 1, flexDirection: "column", gap: 2 },
  grow: { flex: 1 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  text: { fontFamily: FONT.semibold, fontSize: SIZE.small },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  start: { marginBottom: 2 },
});
