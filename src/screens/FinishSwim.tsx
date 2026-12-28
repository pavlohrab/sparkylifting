/** Finish of a swim: the questions of a lift, and the line on the next swim. */
import { StackActions, useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { type InjuryArea, momentOf } from "../core/body";
import type { SwimCard } from "../core/swimCards";
import type { FinishAnswers } from "../core/workoutTypes";
import { addLog } from "../log";
import { needsPainAnswer, saidAtFinish } from "../services/finishRecord";
import { useServices } from "../services/types";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { DiscardSwim } from "./DiscardSwim";
import { hurtOf, isWhole } from "./finishHurt";
import { FinishQuestions } from "./FinishQuestions";
import { PLACES } from "./places";
import { useBody } from "./useBody";
import { useFinish } from "./useFinish";
import { useSecondsSince } from "./useRunning";
import { useSwim } from "./useSwim";
import { clock, counted } from "./words";

/** The places that the prototype has as chips. The others are behind "Something else". */
const USUAL: InjuryArea[] = ["shoulder", "knee", "back"];

export function FinishSwim({ running }: { running: Running }) {
  const { colors } = useTheme();
  const { swims } = useServices();
  const navigation = useNavigation();
  const body = useBody();
  const { state, say, save } = useFinish();
  const { cards: now, failed, again } = useSwim();
  // They are gone as soon as the swim is saved, and the screen stays until Saved is there
  const [cards, setCards] = useState<SwimCard[] | null>(now);
  if (now && now !== cards) setCards(now);
  const seconds = useSecondsSince(running.session.startedAt);
  const [discarding, setDiscarding] = useState(false);
  const [why, setWhy] = useState<string | null>(null);

  const { feel, answer } = saidAtFinish(running);
  const water = [...new Set((running.pool?.hurt ?? []).map(({ area }) => area))];
  const said = hurtOf(running, answer);
  // A swim has no exercises, so a pain names none
  const hurt = Array.isArray(said) ? said.map(({ area }) => ({ key: null, area })) : said;
  const answers: FinishAnswers = { feel, hurt, repeat: [] };
  const whole = isWhole(answer);

  const asked = whole ? JSON.stringify(answers) : null;
  useEffect(() => {
    if (!asked) return;
    let isOld = false;
    swims.preview(JSON.parse(asked) as FinishAnswers, momentOf(new Date()).day).then(
      (line) => {
        if (!isOld) setWhy(line);
      },
      (error: unknown) => addLog(`[Lifting] Could not preview the swim: ${error}`, "ERROR"),
    );
    return () => {
      isOld = true;
    };
  }, [asked, running, swims]);

  const title = "Finish swim";
  const ticked = cards?.filter((card) => card.ticked > 0) ?? [];
  if (!cards || ticked.length === 0) {
    return (
      <Screen>
        <BackBar title={title} onBack={navigation.goBack} />
        <View style={styles.page}>
          {failed && (
            <>
              <Text style={[styles.text, { color: colors.redInk }]}>
                The swim couldn’t be opened.
              </Text>
              <Button kind="soft" label="Try again" onPress={again} />
            </>
          )}
          {cards && (
            <>
              <Text style={[styles.head, { color: colors.ink }]}>No part is ticked yet</Text>
              <Text style={[styles.text, { color: colors.ink2 }]}>
                Go back and tick what you swam.
              </Text>
              <Button kind="soft" label="Back to the swim" onPress={navigation.goBack} />
              <Button kind="danger" label="Discard swim" onPress={() => setDiscarding(true)} />
            </>
          )}
        </View>
        <DiscardSwim
          open={discarding}
          ticked={0}
          onClose={() => setDiscarding(false)}
          onGone={() => navigation.dispatch(StackActions.popTo("Tabs", { screen: "Train" }))}
        />
      </Screen>
    );
  }

  const meters = ticked.reduce((sum, card) => sum + card.ticked * (card.now?.meters ?? 0), 0);
  const unit = meters ? "m swum" : ticked.length === 1 ? "part done" : "parts done";
  const places = [...new Set([...USUAL, ...water])];
  const names = places.map((area) => ({
    key: area as string,
    name: PLACES.find(([, one]) => one === area)![0],
  }));
  // A pain said in the water is in the swim already
  const waits =
    !body || !whole || (hurt === null && water.length === 0 && needsPainAnswer(body, false));

  return (
    <Screen>
      <BackBar title={title} onBack={navigation.goBack} />
      <ScrollView>
        <View style={styles.page}>
          <View accessible style={styles.big}>
            <Text style={[styles.number, { color: colors.ink }]}>
              {(meters || ticked.length).toLocaleString("en")}
            </Text>
            <Text style={[styles.centered, { color: colors.ink2 }]}>{unit}</Text>
          </View>
          <Text style={[styles.centered, { color: colors.ink2 }]}>
            {`Time ${clock(seconds)}, ${counted(ticked.length, "part")}`}
          </Text>
          <FinishQuestions
            water
            feel={feel}
            onFeel={(next) => say({ feel: next })}
            names={names}
            said={water}
            answer={answer}
            onAnswer={(next) => say({ answer: next })}
          />
          {why !== null && !waits && (
            <>
              <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
                Next time
              </Text>
              <Text style={[styles.text, { color: colors.ink2 }]}>{why}</Text>
            </>
          )}
        </View>
      </ScrollView>
      <View style={[styles.foot, { borderColor: colors.line }]}>
        {state === "failed" && (
          <Text accessibilityRole="alert" style={[styles.text, { color: colors.redInk }]}>
            Your swim wasn’t saved. Try again.
          </Text>
        )}
        {waits && body && (
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {whole ? "Answer “Did something hurt?” to save." : "Choose where it hurt."}
          </Text>
        )}
        <Button
          kind="main"
          label="Save swim"
          disabled={waits || state === "saving" || state === "saved"}
          onPress={() => void save(() => swims.finish(answers, momentOf(new Date()).day))}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  big: { alignItems: "center" },
  number: { fontFamily: FONT.bold, fontSize: SIZE.h2 * 2 },
  centered: { fontFamily: FONT.medium, fontSize: SIZE.text, textAlign: "center" },
  foot: { paddingHorizontal: SIZE.gutter, paddingVertical: 12, gap: 8, borderTopWidth: 1 },
});
