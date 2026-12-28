import { StyleSheet, Text } from "react-native";
import { type ColorName, FONT, SIZE, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Press } from "./Press";

type Kind = "main" | "soft" | "quiet" | "danger";

const LOOK: Record<Kind, { ink: ColorName; back?: ColorName; minHeight: number }> = {
  main: { ink: "onAction", back: "action", minHeight: SIZE.mainButton },
  soft: { ink: "ink", back: "soft", minHeight: SIZE.button },
  danger: { ink: "redInk", back: "soft", minHeight: SIZE.button },
  quiet: { ink: "ink", minHeight: SIZE.touch },
};

export function Button(p: {
  label: string;
  /** What a screen reader says, when the label alone doesn't say what it changes. */
  said?: string;
  onPress: () => void;
  kind: Kind;
  disabled?: boolean;
  icon?: IconName;
  /** As high as the main button beside it. */
  tall?: boolean;
}) {
  const { colors } = useTheme();
  const { ink, back, minHeight } = LOOK[p.kind];
  return (
    <Press
      label={p.said ?? p.label}
      onPress={p.onPress}
      disabled={p.disabled}
      style={{
        ...styles.button,
        minHeight: p.tall ? SIZE.mainButton : minHeight,
        backgroundColor: back && colors[back],
        opacity: p.disabled ? 0.45 : 1,
      }}
    >
      {p.icon && <Icon name={p.icon} size={18} color={colors[ink]} />}
      <Text style={[styles.text, styles[p.kind], { color: colors[ink] }]}>{p.label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: SIZE.buttonRadius,
  },
  text: { flexShrink: 1, textAlign: "center", fontFamily: FONT.bold, fontSize: SIZE.text },
  main: { fontSize: 17 },
  soft: {},
  danger: {},
  quiet: { textDecorationLine: "underline" },
});
