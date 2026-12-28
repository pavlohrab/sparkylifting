/** The end of a cardio workout: the minutes, the two questions and Save. */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { workedBy } from "../../core/saved";
import { addLog } from "../../log";
import { useTaps } from "../../screens/ChangeSheets";
import { DiscardMenu } from "../../screens/DiscardMenu";
import { FinishFoot } from "../../screens/FinishFoot";
import { MusclesWorked } from "../../screens/FinishMuscles";
import { FinishQuestions } from "../../screens/FinishQuestions";
import { PLACES } from "../../screens/places";
import { cardioMuscles } from "../../services/cardioTired";
import { useServices } from "../../services/types";
import { FONT, SIZE, useTheme } from "../../theme";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { NotOpened } from "../../ui/NotOpened";
import { useToast } from "../../ui/Toast";
import { muscles } from "../core/rules/muscles";
import { record } from "../services/clock";
import type { Record_, RunView, Said } from "../services/types";
import { Note, Page, Shape } from "./parts";

const NOTHING_SAID: Said = { feel: null, answer: { chosen: {} } };

export function FinishCardio(p: {
  onBack: () => void;
  onGone: () => void;
  onSaved: (entry: Record_) => void;
}) {
  const { cardio } = useServices();
  const { colors } = useTheme();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const [run, setRun] = useState<RunView | null>(null);
  const [isUnread, setUnread] = useState(false);
  const [tries, setTries] = useState(0);
  // Also kept with the running workout. Here it shows at once
  const [atFinish, setAtFinish] = useState<Said | null>(null);
  const saving = useRef(false);
  const [state, setState] = useState<"asking" | "saving" | "saved" | "failed">("asking");

  const read = useEffectEvent((view: RunView | null) => {
    setUnread(false);
    if (view) setRun(view);
    else p.onGone();
  });
  useEffect(() => {
    wait();
    const failed = (error: unknown) => addLog(`[Cardio] Could not read: ${error}`, "ERROR");
    // The clock stands while the questions are open
    void cardio
      .pause()
      .catch(failed)
      .then(() => cardio.running())
      .then(read, (error: unknown) => {
        failed(error);
        setUnread(true);
      });
  }, [cardio, wait, tries]);

  // The Back button of the phone does what the arrow does
  const onBack = useEffectEvent(() => {
    if (saving.current) return true;
    if (run && !run.over) p.onBack();
    else p.onGone();
    return true;
  });
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => onBack());
    return () => listener.remove();
  }, []);

  if (!run) {
    return (
      <>
        <BackBar onBack={p.onBack} />
        {isUnread && (
          <Page>
            <NotOpened
              text="The workout couldn’t be opened."
              again={() => setTries((before) => before + 1)}
            />
          </Page>
        )}
      </>
    );
  }
  const { running, done } = run;
  const { feel, answer } = atFinish ?? running.atFinish ?? NOTHING_SAID;
  const say = (next: Said) => {
    setAtFinish(next);
    cardio.say(next).catch((error: unknown) => {
      addLog(`[Cardio] Could not keep the answers: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    });
  };
  const { name, steps } = running.session;
  /* What was said in Pause stands and is not asked again */
  const where = running.hurt;
  const label = [...PLACES, ["Head", "head"]].find(([, area]) => area === where)?.[0];
  const names = label ? [{ key: where!, name: label }] : [];
  // "" is the key of "Something else" in the questions
  const said = where === "other" ? [""] : names.map((one) => one.key);
  const short = done < 60;
  const chest = running.hurt === "chest-pain";
  const canBack = !run.over;
  const { machine, id, ex, effort } = running.session;
  // The clock stands, so no time of now is needed
  const worked = workedBy(
    muscles(
      machine === "timer"
        ? { kind: "timer", day: 0, ex, effort, sec: done, done }
        : {
            ...{ day: 0, machine, id, done, planned: running.planned },
            ...{ eased: running.eased, steps: record(running, 0).steps },
          },
      cardioMuscles,
    ),
  );
  const minutes = short ? Math.round(done) : Math.round(done / 60);
  const unit = `${short ? "second" : "minute"}${minutes === 1 ? "" : "s"}`;
  const back = () => {
    if (!saving.current && !isTooSoon()) p.onBack();
  };
  const save = async () => {
    if (saving.current || isTooSoon()) return;
    saving.current = true;
    setState("saving");
    const chosen = Object.entries(answer.chosen);
    // A pain without a place is kept as "other", so that Save never waits
    const hurt = chosen.length > 0 ? (chosen[0]![1] ?? "other") : null;
    try {
      const result = await cardio.finish(running.uid, { feel, hurt });
      if (result.state === "saved") {
        setState("saved");
        return p.onSaved(result.entry);
      }
      p.onGone();
    } catch (error) {
      addLog(`[Cardio] Could not save: ${error}`, "ERROR");
      setState("failed");
      saving.current = false;
    }
  };
  const discard = async () => {
    try {
      await cardio.discard();
      p.onGone();
    } catch (error) {
      addLog(`[Cardio] Could not discard: ${error}`, "ERROR");
      show("The workout couldn’t be discarded. Try again.");
    }
  };
  return (
    <>
      <BackBar
        title={`Finish ${name}`}
        onBack={canBack ? back : p.onGone}
        right={
          // With something to save, Back leads to the running workout, which has the menu
          (!canBack || short) && (
            <DiscardMenu
              name={name}
              lost={chest ? "It won’t be saved. The chest pain stays noted." : "It won’t be saved."}
              discard={() => cardio.discard()}
              onGone={p.onGone}
            />
          )
        }
      />
      <Page
        foot={
          !short ? undefined : canBack ? (
            <Button kind="soft" label={`Back to ${name}`} onPress={back} />
          ) : (
            <Button kind="main" label="Close" onPress={() => void discard()} />
          )
        }
      >
        <View accessible>
          <Text style={[styles.big, { color: colors.ink }]}>{minutes}</Text>
          <Text style={[styles.unit, { color: colors.ink2 }]}>{unit}</Text>
        </View>
        <Shape steps={steps} at={run.position} />
        {chest && (
          <Note>
            No more training today. If the pain doesn’t go away or comes back, call 112. No cardio
            until a doctor says yes.
          </Note>
        )}
        {short && <Note>A workout under one minute isn’t saved.</Note>}
        {/* After chest pain nothing is asked */}
        {!short && !chest && (
          <FinishQuestions
            feel={feel}
            onFeel={(next) => say({ feel: next, answer })}
            names={names}
            said={said}
            answer={answer}
            onAnswer={(next) => say({ feel, answer: next })}
          />
        )}
        {!short && !chest && Object.keys(worked).length > 0 && <MusclesWorked levels={worked} />}
      </Page>
      {!short && <FinishFoot state={state} onSave={() => void save()} />}
    </>
  );
}

const styles = StyleSheet.create({
  big: { textAlign: "center", fontFamily: FONT.bold, fontSize: 80 },
  unit: { textAlign: "center", fontFamily: FONT.medium, fontSize: SIZE.text },
});
