/** Cardio in Settings: the warning after chest pain. Without one there is no group. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CHECK } from "../cardio/core/words";
import { CARDIO } from "../cardio/switch";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";

export function CardioRows() {
  const { colors } = useTheme();
  const { cardio } = useServices();
  const { show } = useToast();
  /** "answered" stays until the screen is left, so nothing moves under a second tap. */
  const [state, setState] = useState<"none" | "warned" | "answered">("none");

  useFocusEffect(
    useCallback(() => {
      if (!CARDIO) return;
      cardio.you().then(
        ({ warning, doctor }) =>
          setState(warning && !(doctor && doctor.at > warning.at) ? "warned" : "none"),
        (error: unknown) => addLog(`[Lifting] Could not read the cardio: ${error}`, "ERROR"),
      );
    }, [cardio]),
  );

  if (state === "none") return null;
  const answer = () =>
    cardio.doctorSaidYes().then(
      () => setState("answered"),
      (error: unknown) => {
        addLog(`[Lifting] Could not save the doctor's yes: ${error}`, "ERROR");
        show("That couldn’t be saved. Try again.");
      },
    );
  return (
    <View style={styles.inside}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Cardio
      </Text>
      {state === "warned" ? (
        <>
          <Text style={[styles.text, { color: colors.ink }]}>{CHECK.warning}</Text>
          <Button kind="soft" label="A doctor said yes" onPress={() => void answer()} />
        </>
      ) : (
        <Text style={[styles.text, { color: colors.ink }]}>Cardio is open again.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  inside: { gap: 10 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
