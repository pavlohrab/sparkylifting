import { ScrollView, StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Bands } from "../ui/Bands";
import { Icon, type IconName } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";

const WAYS: { title: string; icon: IconName }[] = [
  { title: "Use a ready-made plan", icon: "dumbbell" },
  { title: "Compound lifts", icon: "dumbbell" },
  { title: "Choose muscles and time", icon: "person-standing" },
  { title: "Start with an empty routine", icon: "plus" },
];

export function Train() {
  const { colors } = useTheme();
  return (
    <Screen top="now">
      <ScrollView>
        <View style={[styles.head, { backgroundColor: colors.now }]}>
          <View style={styles.bands}>
            <Bands height={114} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.onNow }]}>
            Train
          </Text>
          <Text accessibilityRole="header" style={[styles.question, { color: colors.onNow }]}>
            How do you want to start?
          </Text>
        </View>
        <View style={styles.ways}>
          {WAYS.map(({ title, icon }) => (
            // They open nothing yet.
            <Press
              key={title}
              label={title}
              disabled
              onPress={() => {}}
              style={{ ...styles.way, borderColor: colors.line }}
            >
              <Icon name={icon} />
              <Text style={[styles.wayTitle, { color: colors.ink }]}>{title}</Text>
            </Press>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: {
    gap: 12,
    paddingTop: 12,
    paddingHorizontal: SIZE.gutter,
    paddingBottom: 12,
    overflow: "hidden",
  },
  bands: { position: "absolute", top: 0, right: 0 },
  title: { fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  question: { fontFamily: FONT.bold, fontSize: SIZE.heading, letterSpacing: -0.9 },
  ways: { paddingTop: 8, paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  way: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
    opacity: 0.45,
  },
  wayTitle: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
});
