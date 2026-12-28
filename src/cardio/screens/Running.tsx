/** The running workout, paused too, and "It hurts". */
import { useKeepAwake } from "expo-keep-awake";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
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
import { little, stepValues } from "../core";
import type { RunView } from "../services/types";
import { useCardio } from "./context";
import { Shape } from "./parts";
import { clockText } from "./words";

const NUMBERS = {
  bike: { label: "My bike shows levels", levels: { knob: false } },
  climb: { label: "Show steps a minute", levels: { showSteps: true } },
};

export function Running(p: { onLeave: () => void; onFinish: () => void; onGone: () => void }) {
  useKeepAwake();
  const cardio = useCardio();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const [run, setRun] = useState<RunView | null>(null);
  const [sheet, setSheet] = useState<"where" | "chest" | null>(null);
  const [place, setPlace] = useState<string | null>(null);

  const read = useCallback(async () => {
    const view = await cardio.running();
    setRun(view);
    return view;
  }, [cardio]);
  // Read from the saved times, so the clock is right after a lock or a killed app
  const tick = useEffectEvent((view: RunView | null) => {
    setRun(view);
    if (!view) return p.onGone();
    if (view.over && sheet !== "chest") p.onFinish();
  });
  useEffect(() => {
    wait();
    const look = () => void cardio.running().then(tick);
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
      await read();
    } catch (error) {
      addLog(`[Cardio] Could not change the workout: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    }
  };

  if (!run) return null;
  const { running, step, paused } = run;
  const { session, steps, me } = running;
  const [main, ...more] = stepValues(step, session, me);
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
        {paused ? (
          <Text style={[styles.what, ink]}>Paused</Text>
        ) : (
          <>
            <Text style={[styles.big, ink]}>{main?.big}</Text>
            <Text style={[styles.what, ink]}>
              {[main?.unit, ...more.map((v) => `${v.big} ${v.unit}`.trim())]
                .filter(Boolean)
                .join(", ")}
            </Text>
            <Text style={[styles.left, ink]}>{clockText(run.left)}</Text>
            <Text style={[styles.what, { color: colors.ink2 }]}>left</Text>
            <Text style={[styles.what, ink]}>{next}</Text>
          </>
        )}
        <View style={styles.grow} />
        <Shape steps={steps} at={run.position} />
        {paused ? (
          <>
            <Button kind="main" label="Go on" onPress={() => void tap(() => cardio.goOn())} />
            {session.machine !== "timer" && (
              <View style={styles.duo}>
                <View style={styles.half}>
                  <Button
                    kind="soft"
                    label="Easier"
                    disabled={running.notch <= -4}
                    onPress={() => void tap(() => cardio.change(-1))}
                  />
                </View>
                <View style={styles.half}>
                  <Button
                    kind="soft"
                    label="Harder"
                    disabled={running.notch >= 4}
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
                void cardio.chestPain().then(read);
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
              label="Finish here"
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
  big: { textAlign: "center", fontFamily: FONT.bold, fontSize: 80 },
  left: { textAlign: "center", fontFamily: FONT.bold, fontSize: 40 },
  what: { textAlign: "center", fontFamily: FONT.medium, fontSize: SIZE.text },
  grow: { flex: 1 },
  duo: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  sheet: { gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stop: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
