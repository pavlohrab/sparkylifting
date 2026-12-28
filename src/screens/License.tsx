import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LiftingStackParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";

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
      <BackBar title={route.params.title} onBack={navigation.goBack} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>
        <Text style={[styles.text, { color: colors.ink }]}>{text}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: SIZE.gutter },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
