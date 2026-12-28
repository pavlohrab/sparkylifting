import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LiftingStackParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";

export function License({
  route,
  navigation,
}: NativeStackScreenProps<LiftingStackParamList, "License">) {
  const { colors } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  // The lines of a paragraph are one here, so that they wrap to the screen.
  const text = route.params.text.replace(/([^\s]|[^ ] )\n *(?=\S)/g, "$1 ");
  return (
    <View style={[styles.screen, { paddingTop: top, backgroundColor: colors.bg }]}>
      <View style={styles.bar}>
        <Press label="Back" onPress={() => navigation.goBack()} style={styles.back}>
          <Icon name="chevron-left" />
        </Press>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {route.params.title}
        </Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>
        <Text style={[styles.text, { color: colors.ink }]}>{text}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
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
  content: { paddingHorizontal: SIZE.gutter },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
