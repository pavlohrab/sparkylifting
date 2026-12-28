/** The new bests of this month, above the lines of Strength. */
import { type NavigationProp, useNavigation } from "@react-navigation/native";
import { StyleSheet, Text, View } from "react-native";
import { byId } from "../catalog/types";
import { gearOf } from "../core/gear";
import type { Best } from "../core/lookingBack";
import type { LiftingStackParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { Gear } from "../ui/Gear";
import { Press } from "../ui/Press";

export function NewBests({ bests }: { bests: Best[] }) {
  const { colors } = useTheme();
  const { navigate } = useNavigation<NavigationProp<LiftingStackParamList>>();
  if (!bests.length) return null;
  return (
    <>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        New bests this month
      </Text>
      <View style={styles.all}>
        {bests.map(({ key, name, help, kg, reps, seconds }) => {
          const weight = `${kg} kg${help ? " help" : ""}`;
          const amount = reps !== null ? `${reps} ${reps === 1 ? "rep" : "reps"}` : `${seconds} s`;
          const exercise = byId(key);
          const gear = exercise && gearOf(exercise);
          return (
            <Press
              key={key}
              label={`${name}, ${weight}, ${amount}`}
              onPress={() => navigate("Exercise", { id: key })}
              style={{ ...styles.one, backgroundColor: colors.soft }}
            >
              {gear && <Gear kind={gear} still={80} />}
              <Text style={[styles.weight, { color: colors.ink }]}>{weight}</Text>
              <Text style={[styles.sub, { color: colors.ink2 }]}>{amount}</Text>
              <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
            </Press>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  all: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 24 },
  // Three beside each other, and fewer with large text
  one: { flexGrow: 1, flexBasis: 96, maxWidth: "48%", padding: 10, borderRadius: 18 },
  weight: { marginTop: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  name: { marginTop: 4, fontFamily: FONT.bold, fontSize: SIZE.small },
});
