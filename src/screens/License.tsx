import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LiftingStackParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";

export function License({
  route,
  navigation,
}: NativeStackScreenProps<LiftingStackParamList, "License">) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const paragraphs = route.params.text.trim().split(/\n{2,}/);
  return (
    <Screen>
      <View style={styles.bar}>
        <Press label="Back" onPress={() => navigation.goBack()} style={styles.back}>
          <Icon name="chevron-left" />
        </Press>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {route.params.title}
        </Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>
        {paragraphs.map((text, i) => (
          <Paragraph key={i} text={text} />
        ))}
      </ScrollView>
    </Screen>
  );
}

/** Draws the three signs of Markdown that the license uses: `---`, `>` and `**`. */
function Paragraph({ text }: { text: string }) {
  const { colors } = useTheme();
  if (text === "---") {
    return <View testID="line" style={[styles.line, { backgroundColor: colors.line }]} />;
  }
  const quote = text.startsWith(">");
  // The lines of a paragraph are one here, so that they wrap to the screen.
  const words = text.replace(/^> ?/gm, "").replace(/([^\s]|[^ ] )\n *(?=\S)/g, "$1 ");
  return (
    <Text style={[styles.text, quote && styles.quote, { color: colors.ink }]}>
      {words.split("**").map((part, i) =>
        i % 2 === 0 ? (
          part
        ) : (
          <Text key={i} style={styles.bold}>
            {part}
          </Text>
        ),
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 60,
    paddingVertical: 8,
    paddingHorizontal: SIZE.gutter,
  },
  back: {
    width: SIZE.touch,
    height: SIZE.touch,
    marginLeft: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  content: { gap: 20, paddingHorizontal: SIZE.gutter },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  bold: { fontFamily: FONT.bold },
  quote: { marginLeft: 16 },
  line: { height: 1 },
});
