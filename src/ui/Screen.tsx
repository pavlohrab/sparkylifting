import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type ColorName, useTheme } from "../theme";

/** Every screen is in one. It starts below the status bar, so nothing scrolls under the clock. */
export function Screen({ top = "bg", children }: { top?: ColorName; children?: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { paddingTop: insets.top, backgroundColor: colors[top] }]}>
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
