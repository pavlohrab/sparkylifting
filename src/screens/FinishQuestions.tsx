import { StyleSheet, Text, View } from "react-native";
import type { InjuryArea } from "../core/body";
import type { Feel } from "../core/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Chip } from "../ui/Chip";
import { type Answer, OTHER, tapExercise } from "./finishHurt";
import { PLACES } from "./places";

const FEELS: [Feel, string][] = [
  ["easy", "Too easy"],
  ["ok", "Just right"],
  ["hard", "Too hard"],
];

type Props = {
  feel: Feel | null;
  onFeel: (feel: Feel | null) => void;
  /** The exercises of the workout and those that hurt in it. */
  names: { key: string; name: string }[];
  /** The keys that hurt in the workout, which stand. */
  said: string[];
  answer: Answer;
  onAnswer: (answer: Answer) => void;
};

export function FinishQuestions(p: Props) {
  const { colors } = useTheme();
  const { answer, said } = p;
  const all = [...p.names, { key: OTHER, name: "Something else" }];
  return (
    <>
      <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
        How did it feel?
      </Text>
      <View style={styles.chips}>
        {FEELS.map(([feel, label]) => (
          <Chip
            key={feel}
            label={label}
            on={p.feel === feel}
            onPress={() => p.onFeel(p.feel === feel ? null : feel)}
          />
        ))}
      </View>
      <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
        Did something hurt?
      </Text>
      <View style={styles.chips}>
        <Chip
          label="No"
          on={answer.no && said.length === 0}
          onPress={() => said.length === 0 && p.onAnswer({ no: true, chosen: {} })}
        />
        {all.map(({ key, name }) => (
          <Chip
            key={key}
            label={name}
            on={said.includes(key) || answer.chosen[key] !== undefined}
            onPress={() => !said.includes(key) && p.onAnswer(tapExercise(answer, key))}
          />
        ))}
      </View>
      {all
        .filter(({ key }) => answer.chosen[key] !== undefined)
        .map(({ key, name }) => (
          <View key={key} style={styles.where}>
            <Text style={[styles.text, { color: colors.ink }]}>{`Where? ${name}`}</Text>
            <View style={styles.chips}>
              {PLACES.map(([label, area]: [string, InjuryArea]) => (
                <Chip
                  key={area}
                  label={label}
                  on={answer.chosen[key] === area}
                  onPress={() =>
                    p.onAnswer({ ...answer, chosen: { ...answer.chosen, [key]: area } })
                  }
                />
              ))}
            </View>
          </View>
        ))}
      {Object.values(answer.chosen).some(Boolean) && (
        <Text style={[styles.text, { color: colors.ink2 }]}>
          We mark it on your body and leave out or lighten what loads it, until you say that it is
          gone.
        </Text>
      )}
      {(said.length > 0 || Object.keys(answer.chosen).length > 0) && (
        <Text style={[styles.text, { color: colors.ink2 }]}>
          If a joint hurts, the pain is sharp or it stays, see a doctor or a physiotherapist.
        </Text>
      )}
      {p.feel === "hard" && (
        <View style={[styles.note, { backgroundColor: colors.amberSoft }]}>
          <Text style={[styles.strong, { color: colors.ink }]}>Tomorrow, take it easy.</Text>
          <Text style={[styles.text, { color: colors.ink }]}>Rest or train other muscles.</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  where: { gap: 8, marginTop: 8 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  note: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginTop: 16 },
  strong: { fontFamily: FONT.bold, fontSize: SIZE.text },
});
