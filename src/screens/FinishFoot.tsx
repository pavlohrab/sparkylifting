/** Save and Discard at the bottom of Finish, the same for every sport. */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { useTaps } from "./ChangeSheets";
import { type Discard, DiscardAsk } from "./DiscardMenu";

export function FinishFoot(p: {
  state?: "asking" | "saving" | "saved" | "failed";
  /** Without it there is nothing to save. */
  onSave?: () => void;
  discard: Discard;
}) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const [asking, setAsking] = useState(false);
  const busy = p.state === "saving" || p.state === "saved";
  // It can come up under the finger that tapped Finish
  const { wait, isTooSoon } = useTaps();
  useEffect(() => wait(), [wait]);
  return (
    <View style={[styles.foot, { borderColor: colors.line, paddingBottom: bottom + 12 }]}>
      {p.state === "failed" && (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.redInk }]}>
          Your workout wasn’t saved. Try again.
        </Text>
      )}
      {p.onSave && <Button kind="main" label="Save workout" disabled={busy} onPress={p.onSave} />}
      <Button
        kind="quietDanger"
        label="Discard workout"
        disabled={busy}
        onPress={() => !isTooSoon() && setAsking(true)}
      />
      <DiscardAsk {...p.discard} open={asking && !busy} onClose={() => setAsking(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { paddingHorizontal: SIZE.gutter, paddingTop: 12, gap: 8, borderTopWidth: 1 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
