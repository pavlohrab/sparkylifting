/**
 * The running swim. Its parts are never kept here: `useSwim` reads them as they are today.
 */
import { StackActions, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import type { PoolPart } from "../core/poolTypes";
import { isPool, noteFor } from "../core/routineTypes";
import { hasNoParts, type SwimCard } from "../core/swimCards";
import { metersSwum, mostIntensity, swimNow } from "../core/swimNow";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import type { Repeats } from "../services/swimsTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { Sheet } from "../ui/Sheet";
import { Stat } from "../ui/Stat";
import { ToastSlot, useToast } from "../ui/Toast";
import { AddParts } from "./AddParts";
import { useTaps } from "./ChangeSheets";
import { DiscardMenu, partsLost } from "./DiscardMenu";
import { hasLowHands } from "./poolWords";
import { SwimHurts } from "./SwimHurts";
import { SwimPartCard } from "./SwimPartCard";
import { SwimPartChange, SwumAmounts } from "./SwimPartChange";
import { useRunning } from "./useRunning";
import { allDone, useSwim } from "./useSwim";
import { Time } from "./Time";

const metersOf = (cards: SwimCard[], pace: number | null, repeats: (card: SwimCard) => number) => {
  const parts = cards.flatMap((card) =>
    card.now ? [{ ...card.now, repeats: repeats(card) }] : [],
  );
  const { meters, isAbout } = metersSwum(parts, pace);
  return `${isAbout ? "about " : ""}${meters.toLocaleString("en")}`;
};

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
  /** The part that was tapped to see its amounts. The next one shows them without. */
  const [shown, setShown] = useState<number | null>(null);
  const busy = useRef(false);
  const { isTooSoon, wait } = useTaps();
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  /** The place of each card, and the one that was ticked last. */
  const places = useRef<Record<number, number>>({});
  const tapped = useRef<number | null>(null);
  /** The drawing of an earlier card goes when a later one is ticked, and that one stays in place. */
  const placed = (index: number, y: number) => {
    const by = y - (places.current[index] ?? y);
    places.current[index] = y;
    if (tapped.current !== index || !by) return;
    tapped.current = null;
    scroll.current?.scrollTo({ y: Math.max(0, offset.current + by), animated: false });
  };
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
      show("The workout couldn’t be changed. Try again.");
    } finally {
      busy.current = false;
    }
  };
  const tick = (index: number, repeats: Repeats) => {
    // The next card moves under the finger when a part goes
    if (isTooSoon()) return;
    tapped.current = index;
    setUndo(null);
    // Every tap is kept, also while the one before it is saved
    swims.tick(index, repeats, momentOf(new Date()).day).catch((error: unknown) => {
      addLog(`[Lifting] Could not tick the part: ${error}`, "ERROR");
      show("The workout couldn’t be changed. Try again.");
    });
  };
  const correct = (index: number, next: (part: PoolPart) => PoolPart) => {
    swims.correctPart(index, next, momentOf(new Date()).day).catch((error: unknown) => {
      addLog(`[Lifting] Could not correct the part: ${error}`, "ERROR");
      show("The workout couldn’t be changed. Try again.");
    });
  };
  const choose = (index: number, what: "keep" | "notHere") =>
    void change(async () => {
      const { undo: run } = await swims[what](index);
      setUndo({ index, run });
    });

  const remove = (index: number, name: string) => {
    if (isTooSoon()) return;
    wait();
    void change(async () => {
      const { undo: run } = await swims.removePart(index);
      show(`${name} removed.`, { undo: () => void change(run) });
    });
  };

  const plan = running?.pool;
  /** What a card becomes without the yes to it. */
  const withoutYes = (index: number) => {
    if (!plan || !swimmer || !plan.accepted[index]) return "";
    const { [index]: _, ...accepted } = plan.accepted;
    const row = swimNow({ ...plan, accepted }, swimmer)[index];
    return row?.now || row?.joined != null ? "Do the lighter one" : "Leave it out";
  };
  if (!running || !plan) {
    return (
      <Screen>
        <BackBar icon="chevron-down" onBack={navigation.goBack} />
      </Screen>
    );
  }
  const isEmpty = hasNoParts(plan);
  const note = isPool(running.day.routine) ? noteFor(running.day.routine) : "";
  /** The meters of the whole training. Water polo can have none. */
  const planned = metersOf(cards ?? [], swimmer?.pace ?? null, (card) =>
    card.closed ? card.ticked : card.of,
  );
  // The open part is the first one after the last that was ticked
  const isOpen = (card: SwimCard) => card.ticked === 0 && card.of > 0 && !!card.now && !card.closed;
  const last = cards?.reduce((found, card, i) => (card.ticked > 0 ? i : found), 0) ?? 0;
  const later = cards?.findIndex((card, i) => i >= last && isOpen(card)) ?? -1;
  const next = later >= 0 ? later : cards?.findIndex(isOpen);
  const ticked = cards?.filter((card) => card.ticked > 0).length ?? 0;
  const question = asking === null ? null : (cards?.[asking]?.ask ?? null);
  return (
    <Screen top="now">
      <BackBar
        back="now"
        title={running.session.name}
        icon="chevron-down"
        onBack={navigation.goBack}
        right={
          <View style={styles.right}>
            <Button
              // Add part is the main one while there is nothing to finish
              kind={isEmpty ? "soft" : "main"}
              small
              label="Finish"
              onPress={() => navigation.navigate("Finish")}
            />
            <DiscardMenu
              name={running.session.name}
              lost={partsLost(cards?.filter(allDone).length ?? 0, ticked > 0)}
              discard={() => workout.discard()}
              onGone={navigation.goBack}
            />
          </View>
        }
      />
      <ScrollView
        ref={scroll}
        scrollEventThrottle={16}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
        }}
      >
        <View style={styles.page}>
          {failed && (
            <>
              <Text style={[styles.text, { color: colors.redInk }]}>
                The workout couldn’t be opened.
              </Text>
              <Button kind="soft" label="Try again" onPress={again} />
            </>
          )}
          {cards && swimmer && (
            <>
              <View style={[styles.stats, { borderColor: colors.line }]}>
                <Time startedAt={running.session.startedAt} />
                {!isEmpty && planned !== "0" && (
                  <Stat
                    name="Swum"
                    value={`${metersOf(cards, swimmer.pace, (card) => card.ticked)} of ${planned} m`}
                  />
                )}
              </View>
              {note !== "" && <Text style={[styles.text, { color: colors.ink2 }]}>{note}</Text>}
              {cards.map((card, i) => {
                if (plan.removed?.includes(i)) return null;
                // A part that went into another one has no amounts of its own
                const part = card.joined === null ? plan.parts[i] : undefined;
                const hasAmounts = card.ticked > 0 ? !!card.now : !!part;
                const isShown = hasAmounts && (i === next || i === shown);
                return (
                  <SwimPartCard
                    key={i}
                    card={card}
                    onPlace={(y) => placed(i, y)}
                    part={
                      cards.some((other, j) => j !== i && other.now && other.name === card.name)
                        ? i + 1
                        : null
                    }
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
                    takeBackLabel={withoutYes(i)}
                    onNoCorner={() => choose(i, "notHere")}
                    onUndo={
                      undo?.index === i
                        ? () => {
                            setUndo(null);
                            void change(undo.run);
                          }
                        : undefined
                    }
                    onToggle={
                      hasAmounts && i !== next ? () => setShown(shown === i ? null : i) : undefined
                    }
                    amounts={
                      !isShown ? null : card.ticked > 0 ? (
                        <SwumAmounts
                          card={card}
                          now={card.now!}
                          place={plan.place}
                          poolMeters={swimmer.poolMeters}
                          level={swimmer.level}
                          onTick={(repeats) => tick(i, repeats)}
                          onChange={(next) => correct(i, next)}
                        />
                      ) : (
                        <SwimPartChange
                          part={part!}
                          today={card.now && { ...card.now, repeats: card.of }}
                          place={plan.place}
                          poolMeters={swimmer.poolMeters}
                          level={swimmer.level}
                          onChange={(next) => {
                            swims.changePart(i, next).catch((error: unknown) => {
                              addLog(`[Lifting] Could not change the part: ${error}`, "ERROR");
                              show("The workout couldn’t be changed. Try again.");
                            });
                          }}
                          most={mostIntensity(plan, i, swimmer)}
                          onRemove={() => remove(i, card.name)}
                        />
                      )
                    }
                  />
                );
              })}
              {isEmpty && <Text style={[styles.text, { color: colors.ink2 }]}>No parts yet.</Text>}
              <Button
                kind={isEmpty ? "main" : "soft"}
                icon="plus"
                label="Add part"
                onPress={() => setAdding(true)}
              />
            </>
          )}
          <SwimHurts />
        </View>
      </ScrollView>
      <ToastSlot bottom />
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
              show("The workout couldn’t be changed. Try again.");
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
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 28,
    rowGap: 8,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  right: { flexDirection: "row", alignItems: "center", gap: 4 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
