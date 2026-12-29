/** The running workout, paused too, and "It hurts". */
import { useKeepAwake } from "expo-keep-awake";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addLog } from "../../log";
import { useTaps } from "../../screens/ChangeSheets";
import { DiscardMenu } from "../../screens/DiscardMenu";
import { WhereSheet } from "../../screens/WhereSheet";
import { useServices } from "../../services/types";
import { FONT, SIZE, useTheme } from "../../theme";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { Sheet } from "../../ui/Sheet";
import { ToastSlot, useToast } from "../../ui/Toast";
import { stepValues } from "../core";
import { eased, moves, notched } from "../services/clock";
import type { RunStep, RunView, Undo } from "../services/types";
import { FreeRun, PartButtons } from "./FreeRun";
import { Note, Page, Shape } from "./parts";
import { clockText, machineName } from "./words";

/** What of the workout is on the screen. It changes with the time once a second, and not paused. */
const drawn = (v: RunView | null) => v && JSON.stringify([v.running, v.over, Math.ceil(v.left)]);

type Tapped = {
  area: string;
  /** A number went down with it. */
  down: boolean;
  /** The machine is closed for it or for a place before it. */
  closed: boolean;
  undo: Undo;
  before: Tapped | null;
};

const NUMBERS = {
  bike: { label: "My bike shows levels", levels: { knob: false } },
  climb: { label: "Show steps a minute", levels: { showSteps: true } },
};

export function Running(p: { onLeave: () => void; onFinish: () => void; onGone: () => void }) {
  useKeepAwake();
  const { cardio } = useServices();
  const { colors, dark } = useTheme();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const [run, setRun] = useState<RunView | null>(null);
  const [sheet, setSheet] = useState<"where" | "chest" | null>(null);
  /* the last place that was tapped in the sheet, which is saved */
  const [hurt, setHurt] = useState<Tapped | null>(null);

  const [isUnread, setUnread] = useState(false);

  const keep = useCallback(
    (view: RunView | null) => setRun((old) => (drawn(old) === drawn(view) ? old : view)),
    [],
  );
  // Read from the saved times, so the clock is right after a lock or a killed app
  const tick = useEffectEvent((view: RunView | null) => {
    keep(view);
    if (!view) return p.onGone();
    // Back from Finish, an empty workout that ran out still takes a part
    const canAdd = view.running.free && !view.running.over && view.paused;
    if (view.over && !canAdd && sheet !== "chest") p.onFinish();
  });
  useEffect(() => {
    wait();
    const look = () =>
      void cardio.running().then(tick, (error: unknown) => {
        addLog(`[Cardio] Could not read: ${error}`, "ERROR");
        setUnread(true);
      });
    look();
    const timer = setInterval(look, 500);
    return () => clearInterval(timer);
  }, [cardio, wait]);

  /* the last tap was on Easier or Harder */
  const isStepping = useRef(false);
  /** Every quick tap is one more step. Only one right after another button is for that button. */
  const change = (by: -1 | 1) => {
    if (isTooSoon() && !isStepping.current) return;
    isStepping.current = true;
    wait();
    void cardio
      .change(by)
      .then(() => cardio.running())
      .then(keep, (error: unknown) => {
        addLog(`[Cardio] Could not change the workout: ${error}`, "ERROR");
        show("That couldn’t be saved. Try again.");
      });
  };

  /** One tap after another, so that a double tap does one thing. */
  const tap = async (work: () => Promise<unknown>) => {
    if (isTooSoon()) return;
    isStepping.current = false;
    wait();
    try {
      await work();
      keep(await cardio.running());
    } catch (error) {
      addLog(`[Cardio] Could not change the workout: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    }
  };

  const removePart = ({ id, machine }: RunStep) =>
    tap(async () => {
      const taken = await cardio.removePart(id!);
      if (!taken) return;
      show(`${machineName(machine!)} removed.`, {
        undo: () =>
          void tap(async () => {
            const back = await taken.undo();
            if (back.state === "closed") show(back.line);
          }),
      });
    });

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
  if (!run) {
    return (
      <>
        <BackBar back="now" icon="chevron-down" onBack={p.onLeave} />
        {isUnread && (
          <Page>
            <Note>The workout couldn’t be opened. Go back and try again.</Note>
          </Page>
        )}
      </>
    );
  }
  const { running, step, paused } = run;
  const { session, steps, me, free } = running;
  const values = free ? [] : stepValues(step, session, me);
  const [main, ...more] = values;
  /** A button that would take no number its way now is not offered. */
  const canNotch = (by: -1 | 1) =>
    !free && moves(running, notched(running, by, 0))[by < 0 ? "down" : "up"].length > 0;
  const [easierCan, harderCan] = [canNotch(-1), canNotch(1)];
  const now = values.map((v) => v.short || v.big).join(", ");
  /* A number fills the width, words wrap */
  const words = (main?.big.length ?? 0) > 6;
  const after = steps[steps.indexOf(step) + 1];
  const next = !after
    ? "Then you are done"
    : `Next: ${after.effort ? after.name.toLowerCase() : "rest"}`;
  const numbers =
    !free && session.machine === "bike" && me.knob
      ? NUMBERS.bike
      : session.machine === "climb" && !me.showSteps && !me.stairS
        ? NUMBERS.climb
        : null;
  const closeSheet = () => {
    setSheet(null);
    setHurt(null);
  };
  /** A tap on the place saves it. It never ends the workout, so that a wrong tap can be undone. */
  const tapPlace = (area: string) =>
    tap(async () => {
      if (area === hurt?.area) return;
      const then = eased(running, area, 0);
      let undo: Undo | undefined;
      await cardio.hurt(area, "little", (given) => (undo = given));
      // A second place makes nothing easier again, so the button keeps its words
      const down = !!hurt?.down || (!!then && moves(running, then).down.length > 0);
      setHurt({ area, down, closed: !!hurt?.closed || !then, undo: undo!, before: hurt });
    });
  /** After a saved place, every way out of the sheet goes on, unless the machine is closed. */
  const leaveWhere = async () => {
    if (!hurt || hurt.closed) return closeSheet();
    await tap(async () => {
      await cardio.goOn();
      closeSheet();
    });
  };
  /** Takes the last place back. The workout stays as it was before the tap, so paused. */
  const takeBack = (last: Tapped) =>
    tap(async () => {
      await last.undo.undo();
      if (last.before) return setHurt(last.before);
      closeSheet();
    });
  const ink = { color: colors.ink };
  // On the orange of the rest time, with its ink. Paused, the clock stands and has no color
  const onTimer = { color: dark ? colors.bg : colors.ink };
  const timeLeft = (
    <View
      accessible
      style={[styles.time, !paused && [styles.band, { backgroundColor: colors.timer }]]}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={[styles.left, { fontSize: width <= 380 ? 54 : 64 }, paused ? ink : onTimer]}
      >
        {clockText(run.left)}
      </Text>
      <Text style={[styles.unit, paused ? { color: colors.ink2 } : onTimer]}>left</Text>
    </View>
  );
  const bigSize = Math.min(168, width * 0.42);
  return (
    <>
      <BackBar
        back="now"
        title={session.name}
        icon="chevron-down"
        onBack={p.onLeave}
        right={
          <View style={styles.right}>
            <Button
              kind="main"
              small
              label="Finish"
              onPress={() => {
                if (!isTooSoon()) p.onFinish();
              }}
            />
            <DiscardMenu
              name={session.name}
              lost="It won’t be saved."
              discard={() => cardio.discard()}
              onGone={p.onGone}
            />
          </View>
        }
      />
      <View style={[styles.body, { paddingBottom: bottom + 16 }]}>
        {/* It scrolls with large text, so that Pause never leaves the screen */}
        <ScrollView style={styles.grow} contentContainerStyle={styles.numbers}>
          {free ? (
            <FreeRun
              run={run}
              onSet={(key, value, part) => {
                // Not through `tap`: a held button steps fast
                void cardio
                  .setNumber(key, value, part)
                  .then(() => cardio.running())
                  .then(keep, (error: unknown) => {
                    addLog(`[Cardio] Could not set the number: ${error}`, "ERROR");
                    show("That couldn’t be saved. Try again.");
                  });
              }}
              onRemove={(part) => void removePart(part)}
            />
          ) : paused ? (
            <>
              <Text style={[styles.next, ink]}>Paused</Text>
              {session.machine !== "timer" && (
                <Text style={[styles.unit, ink]}>{now.charAt(0).toUpperCase() + now.slice(1)}</Text>
              )}
              {timeLeft}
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
                  style={[
                    styles.big,
                    {
                      fontSize: bigSize,
                      lineHeight: bigSize * 1.15,
                      letterSpacing: bigSize * -0.06,
                    },
                    ink,
                  ]}
                >
                  {main?.big}
                </Text>
              )}
              <Text style={[styles.unit, ink]}>
                {[main?.unit, ...more.map((v) => `${v.big} ${v.unit}`.trim())]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
              {timeLeft}
              <Text style={[styles.next, ink]}>{next}</Text>
            </>
          )}
        </ScrollView>
        {/* Above every button, so none moves under the finger */}
        <ToastSlot />
        {free ? (
          <PartButtons
            run={run}
            onNext={() => void tap(() => cardio.nextPart())}
            onAdd={(machine, minutes) =>
              void tap(async () => {
                const added = await cardio.addPart(machine, minutes);
                if (added.state === "closed") show(added.line);
              })
            }
          />
        ) : (
          <Shape steps={steps} at={run.position} />
        )}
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
                    onPress={() => change(-1)}
                  />
                </View>
                <View style={styles.half}>
                  <Button
                    kind="soft"
                    label="Harder"
                    disabled={!harderCan}
                    onPress={() => change(1)}
                  />
                </View>
              </View>
            )}
            <Button
              kind="quiet"
              label="It hurts"
              onPress={() => {
                if (isTooSoon()) return;
                isStepping.current = false;
                wait();
                setHurt(null);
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
      <WhereSheet
        open={sheet === "where"}
        onClose={leaveWhere}
        more={[
          ["Head", "head"],
          ["Something else", "other"],
        ]}
        chosen={hurt?.area}
        onPlace={(area) => void tapPlace(area)}
        chips={
          <Chip
            label="Chest pain or pressure"
            onPress={() => {
              if (isTooSoon()) return;
              wait();
              setSheet("chest");
              void tapChest();
            }}
          />
        }
      >
        {hurt && (
          <>
            {!hurt.closed && (
              <Button
                kind="soft"
                label={hurt.down ? "Go on easier" : "Go on"}
                onPress={() => void leaveWhere()}
              />
            )}
            <Button
              kind="soft"
              label="Finish"
              onPress={() =>
                void tap(async () => {
                  await cardio.hurt(hurt.area, "worse");
                  // The clock is over now, so Finish opens with the next tick
                  closeSheet();
                })
              }
            />
            <Button kind="quiet" label="Undo" onPress={() => void takeBack(hurt)} />
          </>
        )}
      </WhereSheet>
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
  numbers: { gap: 8, paddingTop: 12 },
  big: { textAlign: "center", fontFamily: FONT.bold, includeFontPadding: false },
  words: { textAlign: "center", fontFamily: FONT.bold, fontSize: 44 },
  unit: { textAlign: "center", fontFamily: FONT.semibold, fontSize: 22 },
  time: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 12 },
  band: { flexWrap: "wrap", borderRadius: 22, paddingVertical: 6, paddingHorizontal: 14 },
  left: { fontFamily: FONT.bold },
  right: { flexDirection: "row", alignItems: "center", gap: 4 },
  next: { textAlign: "center", fontFamily: FONT.bold, fontSize: 24 },
  what: { textAlign: "center", fontFamily: FONT.medium, fontSize: SIZE.text },
  grow: { flex: 1 },
  duo: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  sheet: { gap: 10 },
  stop: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
