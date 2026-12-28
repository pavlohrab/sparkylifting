import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CREDITS } from "../catalog/credits";
import { addLog } from "../log";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "../ui/Press";
import { useToast } from "../ui/Toast";

export function Settings() {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={[styles.screen, { paddingTop: top + 12 }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        Settings
      </Text>
      <View>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
          About
        </Text>
        {CREDITS.map((credit) => (
          <View key={credit.url} style={[styles.credit, { borderColor: colors.line }]}>
            <Link label={credit.name} url={credit.url} size={SIZE.h3} />
            <Text style={[styles.sub, { color: colors.ink2 }]}>{credit.author}</Text>
            <Link label={credit.license} url={credit.licenseUrl} size={SIZE.small} />
            <Text style={[styles.sub, { color: colors.ink2 }]}>{credit.changes}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Link({ label, url, size }: { label: string; url: string; size: number }) {
  const { colors } = useTheme();
  const { show } = useToast();
  return (
    <Press
      role="link"
      label={label}
      onPress={() => {
        Linking.openURL(url).catch((error: unknown) => {
          addLog(`[Lifting] Could not open ${url}: ${error}`, "ERROR");
          show("Your phone couldn't open this page. Check that you have a browser.");
        });
      }}
      style={styles.link}
    >
      <Text style={[styles.linkText, { color: colors.action, fontSize: size }]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 18, paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  title: { fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  credit: { paddingVertical: 8, borderBottomWidth: 1 },
  link: { alignSelf: "flex-start", justifyContent: "center", minHeight: SIZE.touch },
  linkText: { fontFamily: FONT.semibold, textDecorationLine: "underline" },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
