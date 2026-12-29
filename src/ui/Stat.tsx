import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";

/** One number of the running workout under its name. */
export function Stat({ name, value }: { name: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={`${name}, ${value}`}>
      <Text style={[styles.name, { color: colors.ink2 }]}>{name}</Text>
      <Text style={[styles.value, { color: colors.ink }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: FONT.medium, fontSize: SIZE.small },
  value: { fontFamily: FONT.bold, fontSize: 24, fontVariant: ["tabular-nums"] },
});
