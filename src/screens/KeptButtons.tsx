/** Do as planned under one change on Train, with the question for an injury, and the way back. */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";

export function KeptButtons(p: {
  isKept: boolean;
  /** The question for an injury. */
  ask: string | null;
  onKeep: (on: boolean) => void;
}) {
  const { colors } = useTheme();
  const [asking, setAsking] = useState(false);
  const keep = (on: boolean) => {
    setAsking(false);
    p.onKeep(on);
  };
  // Each safe button is last, where the button before it was
  if (p.isKept) return <Button kind="soft" label="Undo" onPress={() => keep(false)} />;
  if (asking) {
    return (
      <View style={styles.ask}>
        <Text style={[styles.text, { color: colors.redInk }]}>{p.ask}</Text>
        <Button kind="danger" label="Do it anyway" onPress={() => keep(true)} />
        <Button kind="soft" label="Not today" onPress={() => setAsking(false)} />
      </View>
    );
  }
  return (
    <Button
      kind="soft"
      label="Do as planned"
      onPress={() => (p.ask ? setAsking(true) : keep(true))}
    />
  );
}

const styles = StyleSheet.create({
  ask: { gap: 8 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
