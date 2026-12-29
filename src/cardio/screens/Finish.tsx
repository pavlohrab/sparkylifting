/** The end of a cardio workout: the minutes, the two questions and Save. */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../../theme";
import { kcalText } from "../../core/poolCalories";
import { addLog } from "../../log";
import { useTaps } from "../../screens/ChangeSheets";
import { FinishFoot } from "../../screens/FinishFoot";
import { FinishQuestions } from "../../screens/FinishQuestions";
import { NothingToSave } from "../../screens/NothingToSave";
import { PLACES } from "../../screens/places";
import { useServices } from "../../services/types";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { DoneCard } from "../../ui/DoneCard";
import { SheetInput } from "../../ui/SheetInput";
import { NotOpened } from "../../ui/NotOpened";
import { Stepper } from "../../ui/Stepper";
import { useToast } from "../../ui/Toast";
import * as clock from "../services/clock";
import { parts } from "../services/free";
import { saidPlaces, sentKcal, stepsUpTo } from "../services/record";
import type { Record_, RunView, Said } from "../services/types";
import { Note, Page, Shape } from "./parts";
import { PartTime } from "./PartTime";
import { machineName } from "./words";

const NOTHING_SAID: Said = { feel: null, answer: { chosen: {} } };
/** Where the time of a workout without a plan begins that was done without the phone. */
const USUAL = 30;
const MOST = 600;

export function FinishCardio(p: {
  onBack: () => void;
  onGone: () => void;
  onDiscarded: () => void;
  /** `kcal` is 0 when there is none to show. */
  onSaved: (entry: Record_, kcal: number) => void;
}) {
  const { colors } = useTheme();
  const { cardio, settings } = useServices();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const [run, setRun] = useState<RunView | null>(null);
  // `undefined` until it is read, so the calories never change under the eye
  const [kg, setKg] = useState<number | null>();
  useEffect(() => {
    settings.weightKg().then(setKg, (error: unknown) => {
      addLog(`[Cardio] Could not read the body weight: ${error}`, "ERROR");
      setKg(null);
    });
  }, [settings]);
  const [isUnread, setUnread] = useState(false);
  const [tries, setTries] = useState(0);
  // Also kept with the running workout. Here it shows at once
  const [atFinish, setAtFinish] = useState<Said | null>(null);
  // For Save, which takes a number that is still being typed and then reads it before a new draw
  const latest = useRef<Said | null>(null);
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
    if (run && (!run.over || (run.running.free && !run.running.over))) p.onBack();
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
  const given = atFinish ?? running.atFinish ?? NOTHING_SAID;
  const { feel, answer, km = "" } = given;
  const say = (change: Partial<Said>) => {
    const next = { ...(latest.current ?? given), ...change };
    latest.current = next;
    setAtFinish(next);
    cardio.say(next).catch((error: unknown) => {
      addLog(`[Cardio] Could not keep the answers: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    });
  };
  const { name, steps } = running.session;
  /* What was said in Pause stands and is not asked again */
  const where = running.hurt;
  /* The chips are the places, as after a swim */
  const names = [...PLACES, ...(where === "head" ? [["Head", "head"]] : [])].map(
    ([label, area]) => ({ key: area!, name: label! }),
  );
  // "" is the key of "Something else" in the questions
  const said = !where ? [] : [where === "other" ? "" : where];
  const short = done < 60 && !given.minutes;
  const chest = running.hurt === "chest-pain";
  // An empty workout that ran out still takes another part
  const canBack = !run.over || (!!running.free && !running.over);
  const minutes = given.minutes ?? Math.round(done / 60);
  const shown = short ? 0 : minutes;
  const unit = `minute${shown === 1 ? "" : "s"}`;
  const back = () => {
    if (!saving.current && !isTooSoon()) p.onBack();
  };
  const distance = (text = km) => {
    const typed = Number(text.trim().replace(",", "."));
    return typed > 0 ? typed : undefined;
  };
  /* the time of each part of an empty workout, as it is saved */
  const begun = running.free ? parts(running.steps, clock.doneSteps(running, 0)) : [];
  const times = !given.minutes
    ? begun
    : stepsUpTo(
        begun.length || !running.free ? begun : [{ machine: run.step.machine!, sec: 1 }],
        given.minutes * 60,
      );
  const hasDistance = times.some((t) => ["tread", "run", "row"].includes(t.machine));
  // Of the workout as it would be saved now. It is over or paused, so the time changes nothing
  const kcal =
    !short && kg !== undefined
      ? sentKcal(clock.measured(running, 0, distance(), given.minutes) as Record_, kg ?? undefined)
      : 0;
  const save = async () => {
    if (saving.current || isTooSoon()) return;
    saving.current = true;
    setState("saving");
    const { feel, answer, km, minutes } = latest.current ?? given;
    const [hurt = null, ...more] = saidPlaces({ answer });
    try {
      // The workout holds one place. The others go on the body first
      for (const area of more) await cardio.hurt(area, "worse");
      const length = distance(km);
      const result = await cardio.finish(running.uid, {
        ...{ feel, hurt },
        ...(length !== undefined && { km: length }),
        ...(minutes && { minutes }),
      });
      if (result.state === "saved") {
        setState("saved");
        const weight = await settings.weightKg().catch(() => null);
        return p.onSaved(result.entry, sentKcal(result.entry, weight ?? undefined));
      }
      p.onGone();
    } catch (error) {
      addLog(`[Cardio] Could not save: ${error}`, "ERROR");
      setState("failed");
      saving.current = false;
    }
  };
  const discard = () => cardio.discard();
  const close = async () => {
    try {
      await discard();
      p.onDiscarded();
    } catch (error) {
      addLog(`[Cardio] Could not discard: ${error}`, "ERROR");
      show("The workout couldn’t be discarded. Try again.");
    }
  };
  const asked = {
    lost: chest ? "It won’t be saved. The chest pain stays noted." : "It won’t be saved.",
    discard,
    onGone: p.onDiscarded,
  };
  const bar = <BackBar title={`Finish ${name}`} onBack={canBack ? back : p.onGone} />;
  const chestNote = chest && (
    <Note>
      No more training today. If the pain doesn’t go away or comes back, call 112. No cardio until a
      doctor says yes.
    </Note>
  );
  const planned = running.free ? USUAL : Math.max(1, Math.round(running.planned / 60));
  const time = (
    <Stepper
      label="Time"
      value={short ? "Not set" : String(minutes)}
      {...(!short && { unit: "min" })}
      min={1}
      max={MOST}
      onLess={!short && minutes > 1 ? () => say({ minutes: minutes - 1 }) : null}
      onMore={minutes < MOST ? () => say({ minutes: short ? planned : minutes + 1 }) : null}
      onType={(typed) => say({ minutes: Math.max(1, Math.round(typed)) })}
    />
  );
  // A workout that the pain ended, or one that is over, has no time to set
  if (short && (chest || !canBack)) {
    return (
      <>
        {bar}
        <NothingToSave head="Under one minute" text="A workout under one minute isn’t saved.">
          {chestNote}
          {canBack ? (
            <Button kind="soft" label={`Back to ${name}`} onPress={back} />
          ) : (
            // Over: there is nothing to lose, and one way out
            <Button kind="soft" label="Close" onPress={() => void close()} />
          )}
        </NothingToSave>
        {canBack && <FinishFoot discard={asked} />}
      </>
    );
  }
  return (
    <>
      {bar}
      <Page>
        <View style={{ gap: 8 }}>
          {/* The card says the minutes, and under it they can be corrected */}
          <DoneCard value={String(shown)} unit={unit} />
          {time}
          {kcal > 0 && <Note>{kcalText(kcal)}</Note>}
        </View>
        {short && (
          <>
            <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
              Under one minute
            </Text>
            <Note>Set the time to save it.</Note>
            <Button kind="soft" label={`Back to ${name}`} onPress={back} />
          </>
        )}
        {short ? null : running.free ? (
          times.map((part, i) => (
            <PartTime key={i} name={machineName(part.machine)} sec={part.sec} />
          ))
        ) : (
          <Shape steps={steps} at={given.minutes ? given.minutes * 60 : run.position} />
        )}
        {!short && hasDistance && (
          <SheetInput
            label="Distance, km (optional)"
            value={km}
            onChangeText={(next) => say({ km: next })}
            inputMode="decimal"
          />
        )}
        {chestNote}
        {/* After chest pain nothing is asked */}
        {!short && !chest && (
          <FinishQuestions
            water
            feel={feel}
            onFeel={(next) => say({ feel: next })}
            names={names}
            said={said}
            answer={answer}
            onAnswer={(next) => say({ answer: next })}
          />
        )}
      </Page>
      <FinishFoot state={state} {...(!short && { onSave: () => void save() })} discard={asked} />
    </>
  );
}

const styles = StyleSheet.create({
  head: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 16 },
});
