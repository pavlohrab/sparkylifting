/** The running workout, paused too, and "It hurts". */
import { useKeepAwake } from "expo-keep-awake";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addLog } from "../../log";
import { useTaps } from "../../screens/ChangeSheets";
import { DiscardMenu } from "../../screens/DiscardMenu";
import { PLACES } from "../../screens/places";
import { FONT, SIZE, useTheme } from "../../theme";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { Sheet } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { adjust, little, stepValues } from "../core";
import type { RunView } from "../services/types";
import { useCardio } from "./context";
import { Shape } from "./parts";
import { clockText } from "./words";

/** What of the workout is on the screen. It changes with the time once a second, and not paused. */
const drawn = (v: RunView | null) => v && JSON.stringify([v.running, v.over, Math.ceil(v.left)]);

const NUMBERS = {
  bike: { label: "My bike shows levels", levels: { knob: false } },
  climb: { label: "Show steps a minute", levels: { showSteps: true } },
};

export function Running(p: { onLeave: () => void; onFinish: () => void; onGone: () => void }) {
  useKeepAwake();
  const cardio = useCardio();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const [run, setRun] = useState<RunView | null>(null);
  const [sheet, setSheet] = useState<"where" | "chest" | null>(null);
  const [place, setPlace] = useState<string | null>(null);

  const keep = useCallback(
    (view: RunView | null) => setRun((old) => (drawn(old) === drawn(view) ? old : view)),
    [],
  );
  // Read from the saved times, so the clock is right after a lock or a killed app
  const tick = useEffectEvent((view: RunView | null) => {
    keep(view);
    if (!view) return p.onGone();
    if (view.over && sheet !== "chest") p.onFinish();
  });
  useEffect(() => {
    wait();
    const look = () =>
      void cardio
        .running()
        .then(tick, (error: unknown) => addLog(`[Cardio] Could not read: ${error}`, "ERROR"));
    look();
    const timer = setInterval(look, 500);
    return () => clearInterval(timer);
  }, [cardio, wait]);

  /** One tap after another, so that a double tap does one thing. */
  const tap = async (work: () => Promise<unknown>) => {
    if (isTooSoon()) return;
    wait();
    try {
      await work();
      keep(await cardio.running());
    } catch (error) {
      addLog(`[Cardio] Could not change the workout: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    }
  };

  /** The stop card shows at once, also when the pain can't be written. */
  const tapChest = async () => {
    try {
      await cardio.chestPain();
      keep(await cardio.running());
    } catch (error) {
      addLog(`[Cardio] Could not note the chest pain: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    }
  };

  // Never a screen without a way out
  if (!run) return <BackBar icon="chevron-down" onBack={p.onLeave} />;
  const { running, step, paused } = run;
  const { session, steps, me } = running;
  const values = stepValues(step, session, me);
  const [main, ...more] = values;
  /** A button that would change nothing now is not offered. */
  const canNotch = (by: -1 | 1) => {
    if (session.machine === "timer" || Math.abs(running.notch + by) > 4) return false;
    const [changed, you] = adjust({ ...session, steps }, me, by);
    const then = stepValues(changed.steps[steps.indexOf(step)]!, changed, you);
    return then.map((v) => v.big).join() !== values.map((v) => v.big).join();
  };
  const [easierCan, harderCan] = [canNotch(-1), canNotch(1)];
  const now = values.map((v) => v.short || v.big).join(", ");
  /* A number fills the width, words wrap */
  const words = (main?.big.length ?? 0) > 6;
  const after = steps[steps.indexOf(step) + 1];
  const next = !after
    ? "Then you are done"
    : `Next: ${after.effort ? after.name.toLowerCase() : "rest"}`;
  const numbers =
    session.machine === "bike" && me.knob
      ? NUMBERS.bike
      : session.machine === "climb" && !me.showSteps && !me.stairS
        ? NUMBERS.climb
        : null;
  const easier = place && little({ ...session, steps }, place, steps.indexOf(step), me);
  const closeSheet = () => {
    setSheet(null);
    setPlace(null);
  };
  const ink = { color: colors.ink };
  return (
    <>
      <BackBar
        title={session.name}
        icon="chevron-down"
        onBack={p.onLeave}
        right={
          <DiscardMenu
            name={session.name}
            lost="It won’t be saved."
            discard={() => cardio.discard()}
            onGone={p.onGone}
          />
        }
      />
      <View style={[styles.body, { paddingBottom: bottom + 16 }]}>
        {/* It scrolls with large text, so that Pause never leaves the screen */}
        <ScrollView style={styles.grow} contentContainerStyle={styles.numbers}>
          {paused ? (
            <>
              <Text style={[styles.next, ink]}>Paused</Text>
              {session.machine !== "timer" && (
                <Text style={[styles.unit, ink]}>{now.charAt(0).toUpperCase() + now.slice(1)}</Text>
              )}
            </>
          ) : (
            <>
              {words ? (
                <Text style={[styles.words, ink]}>{main?.big}</Text>
              ) : (
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1}
                  style={[styles.big, { fontSize: Math.min(168, width * 0.42) }, ink]}
                >
                  {main?.big}
                </Text>
              )}
              <Text style={[styles.unit, ink]}>
                {[main?.unit, ...more.map((v) => `${v.big} ${v.unit}`.trim())]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
              <View accessible style={styles.time}>
                <Text
                  maxFontSizeMultiplier={1.2}
                  style={[styles.left, { fontSize: width <= 380 ? 54 : 64 }, ink]}
                >
                  {clockText(run.left)}
                </Text>
                <Text style={[styles.unit, { color: colors.ink2 }]}>left</Text>
              </View>
              <Text style={[styles.next, ink]}>{next}</Text>
            </>
          )}
        </ScrollView>
        <Shape steps={steps} at={run.position} />
        {paused ? (
          <>
            <Button kind="main" label="Go on" onPress={() => void tap(() => cardio.goOn())} />
            {(easierCan || harderCan) && (
              <View style={styles.duo}>
                <View style={styles.half}>
                  <Button
                    kind="soft"
                    label="Easier"
                    disabled={!easierCan}
                    onPress={() => void tap(() => cardio.change(-1))}
                  />
                </View>
                <View style={styles.half}>
                  <Button
                    kind="soft"
                    label="Harder"
                    disabled={!harderCan}
                    onPress={() => void tap(() => cardio.change(1))}
                  />
                </View>
              </View>
            )}
            <Button
              kind="soft"
              label="Finish"
              onPress={() => {
                if (!isTooSoon()) p.onFinish();
              }}
            />
            <Button
              kind="quiet"
              label="It hurts"
              onPress={() => {
                if (isTooSoon()) return;
                wait();
                setSheet("where");
              }}
            />
            {numbers && (
              <Button
                kind="quiet"
                label={numbers.label}
                onPress={() => void tap(() => cardio.setLevels(numbers.levels))}
              />
            )}
          </>
        ) : (
          <Button
            kind="main"
            icon="pause"
            label="Pause"
            onPress={() => void tap(() => cardio.pause())}
          />
        )}
      </View>
      <Sheet title="Where?" open={sheet === "where"} onClose={closeSheet}>
        <View style={styles.sheet}>
          <View style={styles.chips}>
            {[...PLACES, ["Head", "head"], ["Something else", "other"]].map(([label, area]) => (
              <Chip
                key={area}
                label={label!}
                on={place === area}
                onPress={() => {
                  if (isTooSoon()) return;
                  wait();
                  setPlace(area!);
                }}
              />
            ))}
            <Chip
              label="Chest pain or pressure"
              onPress={() => {
                if (isTooSoon()) return;
                wait();
                setSheet("chest");
                void tapChest();
              }}
            />
          </View>
          {easier && (
            <Button
              kind="soft"
              label="Go on easier"
              onPress={() =>
                void tap(async () => {
                  await cardio.hurt(place!, "little");
                  await cardio.goOn();
                  closeSheet();
                })
              }
            />
          )}
          {place && (
            <Button
              kind="soft"
              label="Finish"
              onPress={() =>
                void tap(async () => {
                  await cardio.hurt(place, "worse");
                  // The clock is over now, so Finish opens with the next tick
                  closeSheet();
                })
              }
            />
          )}
        </View>
      </Sheet>
      <Sheet title="Stop" open={sheet === "chest"} onClose={closeSheet}>
        <View style={styles.sheet}>
          <Text style={[styles.stop, ink]}>Stop. Call emergency services now.</Text>
          <Text style={[styles.what, ink]}>
            Chest pain or pressure that doesn’t go away, or comes with sweating, sickness or
            breathlessness, needs help at once.
          </Text>
          <Button
            kind="main"
            label="Call 112"
            onPress={() => {
              if (!isTooSoon()) void Linking.openURL("tel:112");
            }}
          />
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, gap: 10, paddingHorizontal: SIZE.gutter },
  numbers: { gap: 8 },
  big: { textAlign: "center", fontFamily: FONT.bold },
  words: { textAlign: "center", fontFamily: FONT.bold, fontSize: 44 },
  unit: { textAlign: "center", fontFamily: FONT.semibold, fontSize: 22 },
  time: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 12 },
  left: { fontFamily: FONT.bold },
  next: { textAlign: "center", fontFamily: FONT.bold, fontSize: 24 },
  what: { textAlign: "center", fontFamily: FONT.medium, fontSize: SIZE.text },
  grow: { flex: 1 },
  duo: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  sheet: { gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stop: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
