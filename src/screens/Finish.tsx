import { StackActions, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { keyOf } from "../core/dayPlan";
import type { FinishAnswers } from "../core/workoutTypes";
import type { LiftingStackParamList } from "../navigation";
import { saidAtFinish } from "../services/finishRecord";
import { useServices } from "../services/types";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { setsLost } from "./DiscardMenu";
import { hurtOf, OTHER } from "./finishHurt";
import { FinishFoot } from "./FinishFoot";
import { canRepeat, doneSets, FinishNext } from "./FinishNext";
import { FinishTop } from "./FinishTop";
import { FinishQuestions } from "./FinishQuestions";
import { FinishSwim } from "./FinishSwim";
import { useBody } from "./useBody";
import { useFinish } from "./useFinish";
import { useNextTime } from "./useNextTime";
import { useRunning } from "./useRunning";

/**
 * The exercises that have something to save or to ask about, also one that was removed after it hurt
 * or was chosen here. Without it here its place couldn't be said.
 */
function exercisesOf({ session, hurt, day }: Running, chosen: string[]) {
  const live = session.exercises.map((e) => ({ key: e.key, name: e.name, live: e }));
  const routine = day.routine.sport === "lift" ? day.routine.exercises : [];
  const gone = [...new Set([...hurt.map(({ key }) => key), ...chosen])]
    .filter((key) => key !== OTHER && !live.some((e) => e.key === key))
    .map((key) => {
      const planned = routine.find((one) => keyOf(one) === key);
      const name = hurt.find((one) => one.key === key)?.name ?? planned?.name ?? key;
      return { key, name, live: undefined };
    });
  return [...live, ...gone];
}

export function Finish() {
  const { colors } = useTheme();
  const { workout } = useServices();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList, "Finish">>();
  const now = useRunning();
  // It is gone as soon as it is saved, and the screen stays until Saved is there
  const [running, setRunning] = useState(now);
  if (now && now !== running) setRunning(now);
  const body = useBody();
  const { feel, answer, repeat } = saidAtFinish(running ?? {});
  const { state, say, save } = useFinish();

  const repeatable =
    running && body
      ? running.session.exercises
          .filter((e) => doneSets(e).length > 0 && canRepeat(running, e, body, answer))
          .map((e) => e.key)
      : [];
  const answers: FinishAnswers | null = running && {
    ...{ feel, hurt: hurtOf(running, answer) },
    // Until the body is read we can't tell, and what was chosen stays
    repeat: body ? repeat.filter((key) => repeatable.includes(key)) : repeat,
  };
  const next = useNextTime(running, answers);

  if (running?.pool) return <FinishSwim running={running} />;
  if (!answers || !running) {
    return (
      <Screen>
        <BackBar onBack={navigation.goBack} />
      </Screen>
    );
  }
  const { session } = running;
  const all = exercisesOf(running, Object.keys(answer.chosen));
  const said = [...new Set(running.hurt.map(({ key }) => key))];
  const done = session.exercises.filter((e) => doneSets(e).length > 0);
  const rows = all.filter(
    ({ key, live }) =>
      (live && doneSets(live).length > 0) || said.includes(key) || answer.chosen[key] !== undefined,
  );
  const sets = done.reduce((sum, e) => sum + doneSets(e).length, 0);
  const onSave = () => void save(() => workout.finish(answers, momentOf(new Date()).day));

  const discard = {
    lost: setsLost(session),
    discard: () => workout.discard(),
    onGone: () => navigation.dispatch(StackActions.popTo("Tabs", { screen: "Train" })),
  };

  if (sets === 0 && said.length === 0) {
    return (
      <Screen>
        <BackBar title={`Finish ${session.name}`} onBack={navigation.goBack} />
        <View style={[styles.page, styles.grow]}>
          <Text style={[styles.head, { color: colors.ink }]}>No sets are ticked yet</Text>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {session.exercises.length
              ? "Go back and tick the sets you did."
              : "Go back and add an exercise."}
          </Text>
          <Button kind="soft" label={`Back to ${session.name}`} onPress={navigation.goBack} />
        </View>
        <FinishFoot discard={discard} />
      </Screen>
    );
  }

  return (
    <Screen>
      <BackBar title={`Finish ${session.name}`} onBack={navigation.goBack} />
      <ScrollView>
        <View style={styles.page}>
          <FinishTop running={running} />
          <FinishQuestions
            feel={feel}
            onFeel={(next) => say({ feel: next })}
            names={all}
            said={said}
            answer={answer}
            onAnswer={(next) => say({ answer: next })}
          />
          <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
            Next time
          </Text>
          {rows.map((exercise) => {
            const { key } = exercise;
            const repeats = repeat.includes(key) && repeatable.includes(key);
            return (
              <FinishNext
                key={key}
                running={running}
                exercise={exercise}
                next={next[key]}
                repeats={repeats}
                onRepeat={
                  repeatable.includes(key)
                    ? () =>
                        say({
                          repeat: repeats ? repeat.filter((one) => one !== key) : [...repeat, key],
                        })
                    : undefined
                }
              />
            );
          })}
        </View>
      </ScrollView>
      <FinishFoot state={state} onSave={onSave} discard={discard} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  grow: { flex: 1 },
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
