/**
 * The running swim. Its parts are never kept here: `useSwim` reads them as they are today.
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
import { Stat } from "../ui/Stat";
import { useToast } from "../ui/Toast";
import { AddParts } from "./AddParts";
import { useTaps } from "./ChangeSheets";
import { DiscardMenu } from "./DiscardMenu";
import { hasLowHands } from "./poolWords";
import { SwimHurts } from "./SwimHurts";
import { SwimPartCard } from "./SwimPartCard";
import { SwimPartChange } from "./SwimPartChange";
import { useRunning } from "./useRunning";
import { useSwim } from "./useSwim";
import { Time } from "./Time";
import { counted } from "./words";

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
  const [adding, setAdding] = useState(false);
  /** The part that was removed last, so it can come back where it was. */
  const [gone, setGone] = useState<{ index: number; run: () => Promise<void> } | null>(null);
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

  const remove = (index: number) =>
    void change(async () => {
      const { undo: run } = await swims.removePart(index);
      setGone({ index, run });
    });

  const plan = running?.pool;
  if (!running || !plan) {
    return (
      <Screen>
        <BackBar icon="chevron-down" onBack={navigation.goBack} />
      </Screen>
    );
  }
  // A part stays the open one until it is all done or a later one is ticked
  const isOpen = (card: SwimCard) => card.ticked < card.of && !!card.now && !card.closed;
  const last = cards?.reduce((found, card, i) => (card.ticked > 0 ? i : found), 0) ?? 0;
  const later = cards?.findIndex((card, i) => i >= last && isOpen(card)) ?? -1;
  const next = later >= 0 ? later : cards?.findIndex(isOpen);
  const ticked = cards?.filter((card) => card.ticked > 0).length ?? 0;
  const question = asking === null ? null : (cards?.[asking]?.ask ?? null);
  return (
    <Screen>
      <BackBar
        title={running.session.name}
        icon="chevron-down"
        onBack={navigation.goBack}
        right={
          <View style={styles.right}>
            <Button kind="main" label="Finish" onPress={() => navigation.navigate("Finish")} />
            <DiscardMenu
              name={running.session.name}
              lost={
                ticked
                  ? `You ticked ${counted(ticked, "part")}. ${ticked === 1 ? "It" : "They"} won’t be saved.`
                  : "You haven’t ticked any parts."
              }
              discard={() => workout.discard()}
              onGone={navigation.goBack}
            />
          </View>
        }
      />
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
                <Time startedAt={running.session.startedAt} />
                <Stat
                  name="Swum"
                  value={`${metersOf(cards, (card) => card.ticked)} of ${metersOf(cards, (card) => (card.closed ? card.ticked : card.of))} m`}
                />
              </View>
              {cards.length > 0 && (
                <Text style={[styles.note, { color: colors.ink2 }]}>
                  Tick a part when you are back at the wall.
                </Text>
              )}
              {cards.map((card, i) => {
                if (plan.removed?.includes(i)) {
                  if (gone?.index !== i) return null;
                  return (
                    <View key={i} style={styles.gone}>
                      <Text
                        style={[styles.text, { color: colors.ink2 }]}
                      >{`${card.name} removed`}</Text>
                      <Button
                        kind="soft"
                        label="Undo"
                        onPress={() => {
                          setGone(null);
                          void change(gone.run);
                        }}
                      />
                    </View>
                  );
                }
                return (
                  <SwimPartCard
                    key={i}
                    card={card}
                    poolMeters={swimmer.poolMeters}
                    lowHands={hasLowHands(swimmer)}
                    place={plan.place}
                    isNext={i === next}
                    canKeep={
                      card.ticked === 0 &&
                      (!!card.ask ||
                        !!card.eased ||
                        (card.lacks.length > 0 && !plan.asPlanned.includes(i)))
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
                    change={
                      card.ticked === 0 &&
                      card.joined === null &&
                      plan.parts[i] && (
                        <SwimPartChange
                          part={plan.parts[i]}
                          place={plan.place}
                          poolMeters={swimmer.poolMeters}
                          level={swimmer.level}
                          onChange={(next) => {
                            swims.changePart(i, next).catch((error: unknown) => {
                              addLog(`[Lifting] Could not change the part: ${error}`, "ERROR");
                              show("The swim couldn’t be changed. Try again.");
                            });
                          }}
                          onRemove={() => remove(i)}
                        />
                      )
                    }
                  />
                );
              })}
              <Button
                kind={cards.length === 0 ? "main" : "soft"}
                label="Add part"
                onPress={() => setAdding(true)}
              />
            </>
          )}
          <SwimHurts />
        </View>
      </ScrollView>
      {swimmer && (
        <AddParts
          sport={running.sport === "polo" ? "polo" : "swim"}
          parts={plan.parts.filter((_, i) => !plan.removed?.includes(i))}
          place={plan.place}
          swimmer={swimmer}
          open={adding}
          onClose={() => setAdding(false)}
          onAdd={(part) => {
            swims.addPart(part).catch((error: unknown) => {
              addLog(`[Lifting] Could not add the part: ${error}`, "ERROR");
              show("The swim couldn’t be changed. Try again.");
            });
          }}
        />
      )}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  right: { flexDirection: "row", alignItems: "center", gap: 4 },
  gone: { paddingVertical: 12, gap: 6 },
  note: { fontFamily: FONT.medium, fontSize: SIZE.small },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
