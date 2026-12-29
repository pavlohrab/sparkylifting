import { useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { InjuryArea } from "../core/body";
import type { Feel } from "../core/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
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
  /** A swim: the chips are places, so only "Something else" asks where. */
  water?: boolean;
  /** What was said already is written out, in place of a chip that nothing happens to. */
  saidAsText?: boolean;
};

export function FinishQuestions(p: Props) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { answer, said } = p;
  const [tapped, setOpen] = useState(false);
  // What was chosen here is saved, so it is on the screen also after Back or a stop of the app
  const open = tapped || Object.keys(answer.chosen).length > 0;
  const all = [...p.names, { key: OTHER, name: "Something else" }];
  const tap = (key: string): Answer => {
    if (!p.water || key === OTHER) return tapExercise(answer, key);
    const { [key]: old, ...rest } = answer.chosen;
    const chosen = old === undefined ? { ...answer.chosen, [key]: key as InjuryArea } : rest;
    return { chosen };
  };
  return (
    <>
      <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
        How did it feel?
      </Text>
      <View style={styles.feels}>
        {FEELS.map(([feel, label]) => (
          <View key={feel} style={[styles.feel, { flexBasis: 84 * fontScale }]}>
            <Chip
              label={label}
              on={p.feel === feel}
              onPress={() => p.onFeel(p.feel === feel ? null : feel)}
            />
          </View>
        ))}
      </View>
      <View style={styles.hurt}>
        <Button kind="quiet" label="Did something hurt?" onPress={() => setOpen(true)} />
      </View>
      {open && (
        <View style={styles.chips}>
          {all.map(({ key, name }) =>
            // A place said in the water stands, so it is no button
            p.saidAsText && said.includes(key) ? (
              <View key={key} style={[styles.said, { backgroundColor: colors.soft }]}>
                <Text style={[styles.text, { color: colors.ink }]}>{`${name}, already said`}</Text>
              </View>
            ) : (
              <Chip
                key={key}
                label={name}
                on={said.includes(key) || answer.chosen[key] !== undefined}
                onPress={() => !said.includes(key) && p.onAnswer(tap(key))}
              />
            ),
          )}
        </View>
      )}
      {open &&
        all
          .filter(({ key }) => answer.chosen[key] !== undefined && (!p.water || key === OTHER))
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
  feels: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  feel: { flexGrow: 1 },
  // Its words start where those above do, not the space around them
  hurt: { alignSelf: "flex-start", marginLeft: -18 },
  where: { gap: 8, marginTop: 8 },
  said: { justifyContent: "center", minHeight: SIZE.touch, paddingHorizontal: 4 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  note: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginTop: 16 },
  strong: { fontFamily: FONT.bold, fontSize: SIZE.text },
});
