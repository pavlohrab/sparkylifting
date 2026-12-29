/** The end of a cardio workout: the minutes, the two questions and Save. */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { addLog } from "../../log";
import { useTaps } from "../../screens/ChangeSheets";
import { DiscardMenu } from "../../screens/DiscardMenu";
import { FinishFoot } from "../../screens/FinishFoot";
import { FinishQuestions } from "../../screens/FinishQuestions";
import { PLACES } from "../../screens/places";
import { useServices } from "../../services/types";
import { FONT, SIZE, useTheme } from "../../theme";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { SheetInput } from "../../ui/SheetInput";
import { NotOpened } from "../../ui/NotOpened";
import { useToast } from "../../ui/Toast";
import * as clock from "../services/clock";
import { parts } from "../services/free";
import type { Record_, RunView, Said } from "../services/types";
import { Note, Page, Shape } from "./parts";
import { clockText, machineName } from "./words";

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
  const canBack = !run.over;
  const minutes = short ? Math.round(done) : Math.round(done / 60);
  const unit = `${short ? "second" : "minute"}${minutes === 1 ? "" : "s"}`;
  const back = () => {
    if (!saving.current && !isTooSoon()) p.onBack();
  };
  /* the time of each part of an empty workout */
  const times = running.free ? parts(clock.record(running, 0).steps) : [];
  const hasDistance = times.some((t) => ["tread", "run", "row"].includes(t.machine));
  const save = async () => {
    if (saving.current || isTooSoon()) return;
    saving.current = true;
    setState("saving");
    // A named place comes before "Something else", which is "" and may have none
    const [hurt = null, ...more] = [
      ...new Set(
        Object.entries(answer.chosen)
          .sort(([x], [y]) => y.length - x.length)
          // A pain without a place is kept as "other", so that Save never waits
          .map(([, area]) => area ?? "other"),
      ),
    ];
    try {
      // The workout holds one place. The others go on the body first
      for (const area of more) await cardio.hurt(area, "worse");
      const distance = Number(km.trim().replace(",", "."));
      const result = await cardio.finish(running.uid, {
        ...{ feel, hurt },
        ...(distance > 0 && { km: distance }),
      });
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
        {running.free ? (
          times.map((part, i) => (
            <View key={i} accessible style={styles.part}>
              <Text style={[styles.unit, { color: colors.ink }]}>{machineName(part.machine)}</Text>
              <Text style={[styles.unit, { color: colors.ink2 }]}>{clockText(part.sec)}</Text>
            </View>
          ))
        ) : (
          <Shape steps={steps} at={run.position} />
        )}
        {!short && hasDistance && (
          <SheetInput
            label="Distance, km (optional)"
            value={km}
            onChangeText={(next) => say({ feel, answer, km: next })}
            inputMode="decimal"
          />
        )}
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
      {!short && <FinishFoot state={state} onSave={() => void save()} />}
    </>
  );
}

const styles = StyleSheet.create({
  big: { textAlign: "center", fontFamily: FONT.bold, fontSize: SIZE.h2 * 2 },
  part: { flexDirection: "row", justifyContent: "space-between" },
  unit: { textAlign: "center", fontFamily: FONT.medium, fontSize: SIZE.text },
});
