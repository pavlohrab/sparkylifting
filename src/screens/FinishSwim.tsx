/** Finish of a swim: the questions of a lift, and the line on the next swim. */
import { StackActions, useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { type InjuryArea, momentOf } from "../core/body";
import { kcalText, poolKcal } from "../core/poolCalories";
import { groups } from "../core/poolRows";
import { hasNoParts, type SwimCard } from "../core/swimCards";
import { metersSwum } from "../core/swimNow";
import type { FinishAnswers } from "../core/workoutTypes";
import { addLog } from "../log";
import { saidAtFinish } from "../services/finishRecord";
import { partMinutes } from "../services/finishSwim";
import { useServices } from "../services/types";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { DoneCard } from "../ui/DoneCard";
import { Screen } from "../ui/Screen";
import { Stepper } from "../ui/Stepper";
import { partsLost } from "./DiscardMenu";
import { FinishFoot } from "./FinishFoot";
import { hurtOf } from "./finishHurt";
import { NothingToSave } from "./NothingToSave";
import { FinishQuestions } from "./FinishQuestions";
import { PLACES } from "./places";
import { useFinish } from "./useFinish";
import { useSecondsSince } from "./useRunning";
import { allDone, useSwim } from "./useSwim";
import { notTicked } from "./words";

/** The places that the prototype has as chips. The others are behind "Something else". */
const USUAL: InjuryArea[] = ["shoulder", "knee", "back"];

export function FinishSwim({ running }: { running: Running }) {
  const { colors } = useTheme();
  const { swims, workout } = useServices();
  const navigation = useNavigation();
  const { state, say, save } = useFinish();
  const { cards: now, failed, again } = useSwim();
  // They are gone as soon as the swim is saved, and the screen stays until Saved is there
  const [cards, setCards] = useState<SwimCard[] | null>(now);
  if (now && now !== cards) setCards(now);
  const seconds = useSecondsSince(running.session.startedAt);
  const [why, setWhy] = useState<string | null>(null);
  const { settings } = useServices();
  const [body, setBody] = useState<{ kg: number | null; pace: number | null } | null>(null);
  useEffect(() => {
    Promise.all([settings.weightKg(), swims.settings()]).then(
      ([kg, { pace }]) => setBody({ kg, pace }),
      (error: unknown) => addLog(`[Lifting] Could not read the body weight: ${error}`, "ERROR"),
    );
  }, [settings, swims]);

  const { feel, answer, minutes } = saidAtFinish(running);
  // Parts that took longer than the clock say how long it was
  const started = running.session.startedAt;
  const ofParts = partMinutes(cards ?? [], started, new Date().toISOString());
  const time = minutes ?? ofParts ?? Math.max(1, Math.round(seconds / 60));
  const water = [...new Set((running.pool?.hurt ?? []).map(({ area }) => area))];
  const said = hurtOf(running, answer);
  // A swim has no exercises, so a pain names none
  const hurt = Array.isArray(said) ? said.map(({ area }) => ({ key: null, area })) : said;
  const answers: FinishAnswers = { feel, hurt, repeat: [], ...(minutes && { minutes }) };

  const asked = JSON.stringify(answers);
  useEffect(() => {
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

  const { name } = running.session;
  const title = `Finish ${name}`;
  const ticked = cards?.filter((card) => card.ticked > 0) ?? [];
  const whole = cards?.filter(allDone).length ?? 0;
  const discard = {
    lost: cards ? partsLost(whole, ticked.length > 0) : "It won’t be saved.",
    discard: () => workout.discard(),
    onGone: () => navigation.dispatch(StackActions.popTo("Tabs", { screen: "Train" })),
  };
  if (!cards || ticked.length === 0) {
    return (
      <Screen>
        <BackBar title={title} onBack={navigation.goBack} />
        <NothingToSave
          {...(cards && {
            head: "No parts are ticked yet",
            text:
              running.pool && hasNoParts(running.pool)
                ? "Go back and add a part."
                : "Go back and tick the parts you did.",
          })}
        >
          {failed && (
            <>
              <Text style={[styles.text, { color: colors.redInk }]}>
                The workout couldn’t be opened.
              </Text>
              <Button kind="soft" label="Try again" onPress={again} />
            </>
          )}
          {cards && <Button kind="soft" label={`Back to ${name}`} onPress={navigation.goBack} />}
        </NothingToSave>
        <FinishFoot discard={discard} />
      </Screen>
    );
  }

  // As it was swum and is saved, also when the rest of a part is lighter today
  const done = cards.flatMap((card) => groups(card.rows.filter((row) => row.done)));
  const { meters, isAbout } = metersSwum(done, body?.pace ?? null);
  const open = cards.filter((card) => card.of > 0 && card.ticked === 0).length;
  const kcal = body && poolKcal(done, body.pace, body.kg);
  const unit = meters ? "m swum" : whole === 1 ? "part done" : "parts done";
  const places = [...new Set([...USUAL, ...water])];
  const names = places.map((area) => ({
    key: area as string,
    name: PLACES.find(([, one]) => one === area)![0],
  }));
  return (
    <Screen>
      <BackBar title={title} onBack={navigation.goBack} />
      <ScrollView>
        <View style={styles.page}>
          <DoneCard
            value={`${isAbout ? "About " : ""}${(meters || whole).toLocaleString("en")}`}
            unit={unit}
            // The time stands under it, where it can be corrected
            stats={[{ name: "Parts", value: String(whole) }]}
          />
          <Stepper
            label="Time"
            value={String(time)}
            unit="min"
            min={1}
            max={600}
            onLess={time > 1 ? () => say({ minutes: time - 1 }) : null}
            onMore={time < 600 ? () => say({ minutes: time + 1 }) : null}
            onType={(typed) => say({ minutes: Math.max(1, Math.round(typed)) })}
          />
          {!!kcal && <Text style={[styles.text, { color: colors.ink2 }]}>{kcalText(kcal)}</Text>}
          {open > 0 && (
            <Text style={[styles.text, { color: colors.ink2 }]}>{notTicked(open, "part")}</Text>
          )}
          <FinishQuestions
            water
            saidAsText
            feel={feel}
            onFeel={(next) => say({ feel: next })}
            names={names}
            said={water}
            answer={answer}
            onAnswer={(next) => say({ answer: next })}
          />
          {why !== null && (
            <>
              <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
                Next time
              </Text>
              <Text style={[styles.text, { color: colors.ink2 }]}>{why}</Text>
            </>
          )}
        </View>
      </ScrollView>
      <FinishFoot
        discard={discard}
        state={state}
        onSave={() => void save(() => swims.finish(answers, momentOf(new Date()).day))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
