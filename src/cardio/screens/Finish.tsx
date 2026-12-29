/** The end of a cardio workout: the minutes, the two questions and Save. */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, View } from "react-native";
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
import { useToast } from "../../ui/Toast";
import * as clock from "../services/clock";
import { parts } from "../services/free";
import { saidPlaces, sentKcal } from "../services/record";
import type { Record_, RunView, Said } from "../services/types";
import { Note, Page, Shape } from "./parts";
import { PartTime } from "./PartTime";
import { clockText, machineName } from "./words";

const NOTHING_SAID: Said = { feel: null, answer: { chosen: {} } };

export function FinishCardio(p: {
  onBack: () => void;
  onGone: () => void;
  onDiscarded: () => void;
  /** `kcal` is 0 when there is none to show. */
  onSaved: (entry: Record_, kcal: number) => void;
}) {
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
  const { feel, answer, km = "" } = atFinish ?? running.atFinish ?? NOTHING_SAID;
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
  /* The chips are the places, as after a swim */
  const names = [...PLACES, ...(where === "head" ? [["Head", "head"]] : [])].map(
    ([label, area]) => ({ key: area!, name: label! }),
  );
  // "" is the key of "Something else" in the questions
  const said = !where ? [] : [where === "other" ? "" : where];
  const short = done < 60;
  const chest = running.hurt === "chest-pain";
  // An empty workout that ran out still takes another part
  const canBack = !run.over || (!!running.free && !running.over);
  const minutes = Math.round(done / 60);
  const unit = `minute${minutes === 1 ? "" : "s"}`;
  const back = () => {
    if (!saving.current && !isTooSoon()) p.onBack();
  };
  const distance = () => {
    const typed = Number(km.trim().replace(",", "."));
    return typed > 0 ? typed : undefined;
  };
  /* the time of each part of an empty workout */
  const times = running.free ? parts(running.steps, clock.doneSteps(running, 0)) : [];
  const hasDistance = times.some((t) => ["tread", "run", "row"].includes(t.machine));
  // Of the workout as it would be saved now. It is over or paused, so the time changes nothing
  const kcal =
    !short && kg !== undefined
      ? sentKcal(clock.measured(running, 0, distance()) as Record_, kg ?? undefined)
      : 0;
  const save = async () => {
    if (saving.current || isTooSoon()) return;
    saving.current = true;
    setState("saving");
    const [hurt = null, ...more] = saidPlaces({ answer });
    try {
      // The workout holds one place. The others go on the body first
      for (const area of more) await cardio.hurt(area, "worse");
      const length = distance();
      const result = await cardio.finish(running.uid, {
        ...{ feel, hurt },
        ...(length !== undefined && { km: length }),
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
  if (short) {
    return (
      <>
        {bar}
        <NothingToSave head="Not a minute yet" text="A workout under one minute isn’t saved.">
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
          <DoneCard
            value={String(minutes)}
            unit={unit}
            stats={[{ name: "Time", value: clockText(done) }]}
          />
          {kcal > 0 && <Note>{kcalText(kcal)}</Note>}
        </View>
        {running.free ? (
          times.map((part, i) => (
            <PartTime key={i} name={machineName(part.machine)} sec={part.sec} />
          ))
        ) : (
          <Shape steps={steps} at={run.position} />
        )}
        {hasDistance && (
          <SheetInput
            label="Distance, km (optional)"
            value={km}
            onChangeText={(next) => say({ feel, answer, km: next })}
            inputMode="decimal"
          />
        )}
        {chestNote}
        {/* After chest pain nothing is asked */}
        {!chest && (
          <FinishQuestions
            water
            feel={feel}
            onFeel={(next) => say({ feel: next, answer, km })}
            names={names}
            said={said}
            answer={answer}
            onAnswer={(next) => say({ feel, answer: next, km })}
          />
        )}
      </Page>
      <FinishFoot state={state} onSave={() => void save()} discard={asked} />
    </>
  );
}
