/**
 * The running swim. Its parts are never kept here: `useSwim` reads them as they are today. A swim
 * can't be finished yet. The Finish button goes into `right` of the BackBar, as on Workout.
 */
import { StackActions, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import type { SwimCard } from "../core/swimCards";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { counted } from "./BuilderRow";
import { useTaps } from "./ChangeSheets";
import { hasLowHands } from "./poolWords";
import { SwimPartCard } from "./SwimPartCard";
import { useRunning } from "./useRunning";
import { useSwim } from "./useSwim";

const metersOf = (cards: SwimCard[], repeats: (card: SwimCard) => number) =>
  cards
    .reduce((sum, card) => sum + repeats(card) * (card.now?.meters ?? 0), 0)
    .toLocaleString("en");

export function Swim() {
  const { colors } = useTheme();
  const { swims, workout } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList, "Swim">>();
  const running = useRunning();
  const { cards, swimmer, failed, again } = useSwim();
  const [asking, setAsking] = useState<number | null>(null);
  const [undo, setUndo] = useState<{ index: number; run: () => Promise<void> } | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const busy = useRef(false);
  const { isTooSoon, wait } = useTaps();
  useKeepAwake();
  // A link can be tapped after its swim was discarded
  const [cameEmpty] = useState(!running?.pool);
  const leave = useEffectEvent(() =>
    navigation.dispatch(StackActions.popTo("Tabs", { screen: "Train" })),
  );
  useEffect(() => {
    if (cameEmpty) leave();
  }, [cameEmpty]);
  /** One change at a time, and a failure says what to do. */
  const change = async (work: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
    } catch (error) {
      addLog(`[Lifting] Could not change the swim: ${error}`, "ERROR");
      show("The swim couldn’t be changed. Try again.");
    } finally {
      busy.current = false;
    }
  };
  const tick = (index: number, repeats: number) => {
    setUndo(null);
    // Every tap is kept, also while the one before it is saved
    swims.tick(index, repeats, momentOf(new Date()).day).catch((error: unknown) => {
      addLog(`[Lifting] Could not tick the part: ${error}`, "ERROR");
      show("The swim couldn’t be changed. Try again.");
    });
  };
  const choose = (index: number, what: "keep" | "notHere") =>
    void change(async () => {
      const { undo: run } = await swims[what](index);
      setUndo({ index, run });
    });

  const plan = running?.pool;
  if (!running || !plan) {
    return (
      <Screen>
        <BackBar icon="chevron-down" onBack={navigation.goBack} />
      </Screen>
    );
  }
  const next = cards?.findIndex((card) => card.ticked === 0 && card.now && !card.closed);
  const ticked = cards?.filter((card) => card.ticked > 0).length ?? 0;
  const question = asking === null ? null : (cards?.[asking]?.ask ?? null);
  const discard = async () => {
    if (isTooSoon()) return;
    setDiscarding(false);
    try {
      await workout.discard();
      navigation.goBack();
    } catch (error) {
      addLog(`[Lifting] Could not discard the swim: ${error}`, "ERROR");
      show("The swim couldn’t be discarded. Try again.");
    }
  };

  return (
    <Screen>
      <BackBar title={running.session.name} icon="chevron-down" onBack={navigation.goBack} />
      <ScrollView>
        <View style={styles.page}>
          {failed && (
            <>
              <Text style={[styles.text, { color: colors.redInk }]}>
                The swim couldn’t be opened.
              </Text>
              <Button kind="soft" label="Try again" onPress={again} />
            </>
          )}
          {cards && swimmer && (
            <>
              <View style={styles.stats}>
                <Stat name="Swum" value={`${metersOf(cards, (card) => card.ticked)} m`} />
                <Stat
                  name="Planned"
                  value={`${metersOf(cards, (card) => (card.closed ? card.ticked : card.of))} m`}
                />
              </View>
              <Text style={[styles.note, { color: colors.ink2 }]}>
                Tick a part when you are back at the wall. Stop if it hurts.
              </Text>
              {cards.map((card, i) => (
                <SwimPartCard
                  key={i}
                  card={card}
                  poolMeters={swimmer.poolMeters}
                  lowHands={hasLowHands(swimmer)}
                  place={plan.place}
                  isNext={i === next}
                  canKeep={
                    card.ticked === 0 &&
                    (!!card.ask || (card.lacks.length > 0 && !plan.asPlanned.includes(i)))
                  }
                  canSayNoCorner={plan.noCornerFrom === null || i < plan.noCornerFrom}
                  onTick={(repeats) => tick(i, repeats)}
                  onKeep={() => {
                    if (!card.ask) return choose(i, "keep");
                    wait();
                    setAsking(i);
                  }}
                  onTakeBack={
                    card.ticked === 0 && plan.accepted[i] && !card.ask && card.loads.length > 0
                      ? () => void change(() => swims.takeBack(i))
                      : undefined
                  }
                  onNoCorner={() => choose(i, "notHere")}
                  onUndo={
                    undo?.index === i
                      ? () => {
                          setUndo(null);
                          void change(undo.run);
                        }
                      : undefined
                  }
                />
              ))}
            </>
          )}
          <Button
            kind="danger"
            label="Discard swim"
            onPress={() => {
              wait();
              setDiscarding(true);
            }}
          />
        </View>
      </ScrollView>
      <Sheet
        title={question ?? ""}
        open={question !== null}
        onClose={() => setAsking(null)}
        footer={
          // The safe one is at the bottom
          <>
            <Button
              kind="danger"
              label="Do it anyway"
              onPress={() => {
                if (isTooSoon()) return;
                setAsking(null);
                if (asking !== null) choose(asking, "keep");
              }}
            />
            <Button
              kind="soft"
              label="Not today"
              onPress={() => {
                if (!isTooSoon()) setAsking(null);
              }}
            />
          </>
        }
      >
        {null}
      </Sheet>
      <Sheet title="Discard this swim?" open={discarding} onClose={() => setDiscarding(false)}>
        <View style={styles.ask}>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {ticked
              ? `You ticked ${counted(ticked, "part")}. ${ticked === 1 ? "It" : "They"} won’t be saved.`
              : "You haven’t ticked any parts."}
          </Text>
          <Button kind="danger" label="Discard swim" onPress={() => void discard()} />
          <Button kind="soft" label="Keep going" onPress={() => setDiscarding(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

function Stat({ name, value }: { name: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.note, { color: colors.ink2 }]}>{name}</Text>
      <Text style={[styles.number, { color: colors.ink }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  stat: { flex: 1 },
  note: { fontFamily: FONT.medium, fontSize: SIZE.small },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  number: { fontFamily: FONT.bold, fontSize: 24, fontVariant: ["tabular-nums"] },
  ask: { gap: 10 },
});
