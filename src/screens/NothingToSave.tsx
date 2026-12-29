/** Finish with nothing to save, the same for every sport. The way back stands under the text. */
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";

export function NothingToSave(p: { head?: string; text?: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <ScrollView style={styles.grow} contentContainerStyle={styles.page}>
      {p.head && <Text style={[styles.head, { color: colors.ink }]}>{p.head}</Text>}
      {p.text && <Text style={[styles.text, { color: colors.ink2 }]}>{p.text}</Text>}
      {p.children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
