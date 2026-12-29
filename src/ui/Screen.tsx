import { BottomTabBarHeightContext } from "@react-navigation/bottom-tabs";
import { NavigationContext } from "@react-navigation/native";
import { type ReactNode, useContext } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type ColorName, useTheme } from "../theme";
import { ToastSlot } from "./Toast";

/** Every screen is in one. It starts below the status bar, so nothing scrolls under the clock. */
export function Screen({ top = "bg", children }: { top?: ColorName; children?: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Under the tabs their bar already stands on the edge of the phone
  const tabs = useContext(BottomTabBarHeightContext);
  const inNavigator = useContext(NavigationContext) !== undefined;
  return (
    <View style={[styles.fill, { paddingTop: insets.top, backgroundColor: colors[top] }]}>
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <View style={styles.fill}>{children}</View>
        {/* A message takes room here, so on no screen it lies over a button */}
        {inNavigator && <ToastSlot under bottom={tabs === undefined} tabs={tabs ?? 0} />}
      </View>
    </View>
  );
}

/** The buttons at the foot of a screen. A message stands above them, so they never move under a tap. */
export function Foot({
  space = 12,
  style,
  children,
}: {
  /** Under the buttons, above the bar of the phone. */
  space?: number;
  style?: ViewStyle | ViewStyle[];
  children: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  const inNavigator = useContext(NavigationContext) !== undefined;
  return (
    <>
      {inNavigator && <ToastSlot />}
      <View style={[{ paddingBottom: bottom + space }, style]}>{children}</View>
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
