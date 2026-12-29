/** The same place and size for the picture of every row: lifting, pool and cardio. */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

export function Pic({ children }: { children: ReactNode }) {
  return <View style={styles.box}>{children}</View>;
}

const styles = StyleSheet.create({
  box: { width: 52, minHeight: 52, alignItems: "center", justifyContent: "center" },
});
