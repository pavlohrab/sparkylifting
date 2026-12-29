import { type NavigationProp, useNavigation } from "@react-navigation/native";
import { Linking, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { CREDITS } from "../catalog/credits";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { useToast } from "../ui/Toast";
import { CardioRows } from "./CardioRows";
import { CopyButtons } from "./CopyButtons";
import { HealthRow } from "./HealthRow";
import { SparkyRows } from "./SparkyRows";
import { SwimRows } from "./SwimRows";
import { TrainingRows } from "./TrainingRows";

/** The height of a line in our font, for a size of 1. */
const LINE = 1.303;

export function Settings() {
  const { colors } = useTheme();
  const { navigate } = useNavigation<NavigationProp<LiftingStackParamList>>();
  const { show } = useToast();
  const { fontScale } = useWindowDimensions();
  // The link at the top of an entry is higher than its text, so the text at the end gets as much room.
  const room = Math.max(0, (SIZE.touch - LINE * SIZE.h3 * fontScale) / 2);
  const open = (url: string) => {
    Linking.openURL(url).catch((error: unknown) => {
      addLog(`[Lifting] Could not open ${url}: ${error}`, "ERROR");
      show("Your phone couldn’t open this page. Check that you have a browser.");
    });
  };
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.screen}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          Settings
        </Text>
        <SparkyRows />
        <TrainingRows />
        <HealthRow />
        <SwimRows />
        <CardioRows />
        <CopyButtons />
        <View style={styles.imports}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
            Import
          </Text>
          <Button kind="soft" label="Import a plan" onPress={() => navigate("ImportPlan")} />
          <Button kind="soft" label="Import from Hevy" onPress={() => navigate("ImportHevy")} />
        </View>
        <View>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
            About
          </Text>
          {CREDITS.map((credit) => (
            <View
              key={credit.url}
              style={[styles.credit, { borderColor: colors.line, paddingBottom: 8 + room }]}
            >
              <Link label={credit.name} onPress={() => open(credit.url)} size={SIZE.h3} />
              <Text style={[styles.sub, { color: colors.ink2 }]}>{credit.author}</Text>
              <Link
                label={credit.license}
                onPress={() =>
                  "text" in credit
                    ? navigate("License", { title: credit.license, text: credit.text })
                    : open(credit.licenseUrl)
                }
                size={SIZE.small}
              />
              <Text style={[styles.sub, { color: colors.ink2 }]}>{credit.changes}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

function Link({ label, onPress, size }: { label: string; onPress: () => void; size: number }) {
  const { colors } = useTheme();
  return (
    <Press role="link" label={label} onPress={onPress} style={styles.link}>
      <Text style={[styles.linkText, { color: colors.action, fontSize: size }]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 18, paddingTop: 12, paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  title: { fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  imports: { gap: 8 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  credit: { paddingTop: 8, borderBottomWidth: 1 },
  link: { alignSelf: "flex-start", justifyContent: "center", minHeight: SIZE.touch },
  linkText: { fontFamily: FONT.semibold, textDecorationLine: "underline" },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
