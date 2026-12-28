import { useState } from "react";
import { StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";

/** The text field for sheets. */
export function SheetInput({
  label,
  onBlur,
  ...input
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
} & Pick<TextInputProps, "autoFocus" | "placeholder" | "inputMode" | "onBlur"> &
  Pick<TextInputProps, "autoCapitalize" | "autoCorrect" | "keyboardType">) {
  const { colors } = useTheme();
  const [active, setActive] = useState(false);
  return (
    <View style={styles.field}>
      <Text
        accessible={false}
        importantForAccessibility="no"
        style={[styles.label, { color: colors.ink }]}
      >
        {label}
      </Text>
      <TextInput
        {...input}
        accessibilityLabel={label}
        autoComplete="off"
        placeholderTextColor={colors.ink2}
        onFocus={() => setActive(true)}
        onBlur={(event) => {
          setActive(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          {
            color: colors.ink,
            backgroundColor: colors.bg,
            borderColor: active ? colors.ink : colors.soft2,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6, marginTop: 14 },
  label: { fontFamily: FONT.bold, fontSize: SIZE.text },
  input: {
    minHeight: SIZE.field,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderRadius: SIZE.fieldRadius,
    fontFamily: FONT.medium,
    fontSize: SIZE.text,
  },
});
