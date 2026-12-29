/** The first card of Train: the workout that comes, with what to load and one big Start. */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Press } from "../ui/Press";
import { Still } from "./BuilderRow";
import { Art, type HeroArt } from "./HeroArt";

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
}) {
  const { colors } = useTheme();
  const { title, size, rows } = p;
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, SHOWN);
  const more = rows.length - shown.length;
  const said = [title, size, ...shown.map(({ name, text }) => `${name} ${text}`)].join(", ");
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
            <Text accessibilityRole="header" style={[styles.title, { color: colors.onNow }]}>
              {title}
            </Text>
            <Text style={[styles.sub, { color: colors.onNow2 }]}>{size}</Text>
          </View>
          {p.art && <Art art={p.art} />}
        </View>
        {shown.map(({ name, text, catalogId }, i) => (
          <View key={i} style={styles.exercise}>
            {catalogId !== undefined && (
              <View style={styles.thumb}>
                <View style={styles.shrunk}>
                  <Still catalogId={catalogId} name={name} />
                </View>
              </View>
            )}
            <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
            <Text style={[styles.text, { color: colors.ink2 }]}>{text}</Text>
          </View>
        ))}
      </Press>
      {more > 0 && <Button kind="quiet" label={`and ${more} more`} onPress={() => setAll(true)} />}
      {p.onStart && (
        <View style={styles.start}>
          <Button kind="main" label="Start" onPress={p.onStart} />
        </View>
      )}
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
  exercise: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 54 },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 9,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  shrunk: { transform: [{ scale: 40 / 52 }] },
  name: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.text },
  text: { fontFamily: FONT.semibold, fontSize: SIZE.small },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  start: { marginTop: 4, marginBottom: 2 },
});
