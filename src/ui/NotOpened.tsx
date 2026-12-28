/** Says that something couldn't be read, with a button to read it again. */
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "./Button";

export function NotOpened(p: { text: string; again: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.all}>
      <Text style={[styles.text, { color: colors.redInk }]}>{p.text}</Text>
      <Button kind="soft" label="Try again" onPress={p.again} />
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 12, alignItems: "flex-start" },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
