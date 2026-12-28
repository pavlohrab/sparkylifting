/** Save at the bottom of Finish, the same for every sport. */
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";

export function FinishFoot(p: {
  state: "asking" | "saving" | "saved" | "failed";
  onSave: () => void;
}) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.foot, { borderColor: colors.line, paddingBottom: bottom + 12 }]}>
      {p.state === "failed" && (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.redInk }]}>
          Your workout wasn’t saved. Try again.
        </Text>
      )}
      <Button
        kind="main"
        label="Save workout"
        disabled={p.state === "saving" || p.state === "saved"}
        onPress={p.onSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { paddingHorizontal: SIZE.gutter, paddingTop: 12, gap: 8, borderTopWidth: 1 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
