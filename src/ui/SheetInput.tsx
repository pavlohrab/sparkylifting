import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useState } from "react";
import { StyleSheet, Text, type TextInputProps, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";

/** The text field for sheets. A plain TextInput would stay behind the keyboard there. */
export function SheetInput({
  label,
  onBlur,
  ...input
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
} & Pick<TextInputProps, "placeholder" | "inputMode" | "onBlur">) {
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
      <BottomSheetTextInput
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
