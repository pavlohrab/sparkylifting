import { useNavigation, usePreventRemove, StackActions } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { byId } from "../catalog/types";
import { momentOf } from "../core/body";
import { gearOf } from "../core/gear";
import type { Feel, FinishAnswers } from "../core/workoutTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { needsPainAnswer } from "../services/finishRecord";
import { useServices } from "../services/types";
import type { Running, WorkoutServices } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Gear } from "../ui/Gear";
import { Screen } from "../ui/Screen";
import { DiscardMenu } from "./DiscardMenu";
import { type Answer, hurtOf, isWhole, NO_ANSWER } from "./finishHurt";
import { canRepeat, doneSets, FinishNext } from "./FinishNext";
import { FinishQuestions } from "./FinishQuestions";
import { useBody } from "./useBody";
import { useNextTime } from "./useNextTime";
import { useRunning, useSecondsSince } from "./useRunning";
import { clock, counted } from "./words";

type Said = { feel: Feel | null; answer: Answer; repeat: string[] };
/** What was said for a workout that isn't saved yet, so a look back at it loses no pain. */
const unsaved = new Map<string, Said>();
const NOTHING: Said = { feel: null, answer: NO_ANSWER, repeat: [] };

/** It is outside the component, because the React compiler can't compile a `try` in it. */
async function save(workout: WorkoutServices, answers: FinishAnswers): Promise<boolean> {
  try {
    await workout.finish(answers, momentOf(new Date()).day);
    return true;
  } catch (error) {
    addLog(`[Lifting] Could not save the workout: ${error}`, "ERROR");
    return false;
  }
}

/** The exercises that have something to save or to ask about, also one that hurt and was removed. */
function exercisesOf({ session, hurt }: Running) {
  const live = session.exercises.map((e) => ({ key: e.key, name: e.name, live: e }));
  const gone = hurt
    .filter(({ key }) => !live.some((e) => e.key === key))
    .map(({ key, name }) => ({ key, name, live: undefined }));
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
  const lighter = useNextTime(running);
  const id = running?.session.id ?? "";
  const [{ feel, answer, repeat }, setSaid] = useState(() => unsaved.get(id) ?? NOTHING);
  const say = (part: Partial<Said>) => {
    const next = { feel, answer, repeat, ...part };
    unsaved.set(id, next);
    setSaid(next);
  };
  const [state, setState] = useState<"asking" | "saving" | "saved" | "failed">("asking");
  const saving = useRef(false);
  const seconds = useSecondsSince(running?.session.startedAt);

  usePreventRemove(state === "saving", () => {});
  useEffect(() => {
    if (state === "saved") navigation.dispatch(StackActions.replace("Saved"));
  }, [state, navigation]);

  // A swim is finished on this screen from Task 18d2 on
  if (!running || running.pool) {
    return (
      <Screen>
        <BackBar onBack={navigation.goBack} />
      </Screen>
    );
  }
  const { session } = running;
  const all = exercisesOf(running);
  const said = [...new Set(running.hurt.map(({ key }) => key))];
  const done = session.exercises.filter((e) => doneSets(e).length > 0);
  const rows = all.filter(
    ({ key, live }) =>
      (live && doneSets(live).length > 0) || said.includes(key) || answer.chosen[key] !== undefined,
  );
  const sets = done.reduce((sum, e) => sum + doneSets(e).length, 0);
  const open = session.exercises.flatMap((e) => e.sets).filter((s) => !s.warmup).length - sets;
  const gear = [...new Set(done.map((e) => byId(e.key)).flatMap((e) => (e ? gearOf(e) : null)))];
  const repeatable = body
    ? done.filter((e) => canRepeat(running, e, body, answer)).map((e) => e.key)
    : [];
  const hurt = hurtOf(running, answer);
  // TODO 19b: a comeback asks too
  const waits = !body || !isWhole(answer) || (hurt === null && needsPainAnswer(body, false));
  const today = momentOf(new Date()).day;

  const onSave = async () => {
    if (saving.current || waits) return;
    saving.current = true;
    setState("saving");
    const answers = { feel, hurt, repeat: repeat.filter((key) => repeatable.includes(key)) };
    const ok = await save(workout, answers);
    saving.current = ok;
    if (ok) unsaved.delete(id);
    setState(ok ? "saved" : "failed");
  };

  if (sets === 0 && said.length === 0) {
    return (
      <Screen>
        <BackBar
          title={`Finish ${session.name}`}
          onBack={navigation.goBack}
          right={<DiscardMenu session={session} onGone={navigation.goBack} />}
        />
        <View style={styles.page}>
          <Text style={[styles.head, { color: colors.ink }]}>No sets are ticked yet</Text>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            Go back and tick the sets you did.
          </Text>
          <Button kind="soft" label={`Back to ${session.name}`} onPress={navigation.goBack} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <BackBar title={`Finish ${session.name}`} onBack={navigation.goBack} />
      <ScrollView>
        <View style={styles.page}>
          <View style={styles.gear}>
            {gear.map((kind) => kind && <Gear key={kind} kind={kind} large />)}
          </View>
          <Text style={[styles.head, { color: colors.ink }]}>{`${counted(sets, "set")} done`}</Text>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {`Time ${clock(seconds)}, ${counted(done.length, "exercise")}`}
          </Text>
          {open > 0 && (
            <Text style={[styles.text, { color: colors.ink2 }]}>
              {`${counted(open, "set")} ${open === 1 ? "isn’t" : "aren’t"} ticked and won’t be saved.`}
            </Text>
          )}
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
                lighter={lighter}
                answer={answer}
                repeats={repeats}
                isToday={momentOf(new Date(session.startedAt)).day === today}
                onRepeat={
                  repeatable.includes(key) && !lighter[key]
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
      <View style={[styles.foot, { borderColor: colors.line }]}>
        {state === "failed" && (
          <Text accessibilityRole="alert" style={[styles.text, { color: colors.redInk }]}>
            Your workout wasn’t saved. Try again.
          </Text>
        )}
        {waits && body && (
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {isWhole(answer) ? "Answer “Did something hurt?” to save." : "Choose where it hurt."}
          </Text>
        )}
        <Button
          kind="main"
          label="Save workout"
          disabled={waits || state === "saving" || state === "saved"}
          onPress={() => void onSave()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  gear: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center" },
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  foot: { paddingHorizontal: SIZE.gutter, paddingVertical: 12, gap: 8, borderTopWidth: 1 },
});
