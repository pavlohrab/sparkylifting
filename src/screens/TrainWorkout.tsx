import { CommonActions, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import type { StartWhat } from "../cardio/services/types";
import { momentOf } from "../core/body";
import { keyOf } from "../core/dayPlan";
import { waitText } from "../core/poolReady";
import { isPool, type PoolRoutine, type Routine } from "../core/routineTypes";
import { EASY, swum } from "../core/swimNow";
import type { Change, DayItem } from "../core/targetTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { counted } from "./BuilderRow";
import { placeOf, planOf } from "./poolWords";
import { TodayList } from "./TodayList";
import { useCardioRun } from "./useCardioRun";
import { useRunning } from "./useRunning";
import { allDone, useSwim } from "./useSwim";

type Navigation = NativeStackNavigationProp<LiftingStackParamList>;
type LeftOut = { changes: Change[]; items: DayItem[] };
type How = {
  asPlanned?: string[];
  easy?: boolean;
};
/** `next` is what was to be started, and `replace` starts it in place of the running one. */
type Busy = { running: string; next: string; replace: () => void };

/**
 * Starts a workout or a swim. While another one runs, `busy` asks about it. When the body leaves out
 * all of it, `leftOut` says what and why.
 */
export function useStart() {
  const { workout, swims, cardio } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<Navigation>();
  const [leftOut, setLeftOut] = useState<LeftOut | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const starting = useRef(false);
  /** Back from it leads to Train, also when it was started in the ready-made ones. */
  const goTo = (name: "Workout" | "Swim" | "CardioRun") => {
    const tabs = navigation.getState().routes.find((route) => route.name === "Tabs");
    // On Train itself this is the navigation of the tabs
    if (!tabs) return navigation.navigate(name);
    // Its type doesn't take a route as it is, but without its state the tabs would begin again
    const state = { index: 1, routes: [tabs, { name }] } as Parameters<
      typeof CommonActions.reset
    >[0];
    navigation.dispatch(CommonActions.reset(state));
  };
  /** Says what the body leaves out. */
  const tell = (routine: Routine, items: DayItem[]) => {
    const changes = items.map((item): Change => {
      const exercises = routine.sport === "lift" ? routine.exercises : [];
      const exercise = exercises.find((e) => keyOf(e) === item.key);
      return { key: item.key, name: exercise?.name ?? "", kind: "out", why: item.why };
    });
    setLeftOut({ changes, items });
  };
  /** Why a ready-made swim can't be started yet. The easy parts alone are free for everybody. */
  const waiting = async (routine: PoolRoutine, how: How, today: string) => {
    if (how.easy) return "";
    const { body: now, comeback } = await swims.swimmer(today);
    return waitText(routine, now, comeback);
  };
  /** Why each part of a swim doesn't come today. */
  const tellSwim = async (routine: PoolRoutine, how: How, today: string) => {
    const rows = await swims.show(planOf(routine.parts, placeOf(routine)), today);
    const wait = await waiting(routine, how, today);
    const changes = rows.map((row, i): Change => {
      const why = how.easy ? "Only the light parts today." : wait || row.why;
      return { key: String(i), name: row.name, kind: "out", why };
    });
    setLeftOut({ changes, items: [] });
  };
  const start = async (routine: Routine, how: How = {}) => {
    const { asPlanned = [], easy = false } = how;
    if (starting.current) return;
    starting.current = true;
    try {
      const today = momentOf(new Date()).day;
      const result = isPool(routine)
        ? await swims.start(routine, today, easy)
        : await workout.start(routine, today, asPlanned);
      if (result.state === "started") goTo(isPool(routine) ? "Swim" : "Workout");
      else if (result.state === "running") {
        const replace = () => void discardAndStart(routine, how);
        setBusy({ running: result.name, next: routine.name, replace });
      } else if (isPool(routine)) await tellSwim(routine, how, today);
      else tell(routine, result.items);
    } catch (error) {
      addLog(`[Lifting] Could not start the workout: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    } finally {
      starting.current = false;
    }
  };
  /** A lifting workout that gets its exercises while it runs. */
  const startLift = () => {
    const routine = { id: newUuid(), name: "Lifting", folder: null, exercises: [] };
    return start({ ...routine, sport: "lift" });
  };
  /** Ends whatever goes on, without saving it. */
  const discardRunning = async () =>
    (await cardio.running()) ? cardio.discard() : workout.discard();
  const inItsPlace = (again: () => Promise<void>) => {
    setBusy(null);
    discardRunning().then(again, (error: unknown) => {
      addLog(`[Lifting] Could not replace the workout: ${error}`, "ERROR");
      show("The workout couldn’t be discarded. Try again.");
    });
  };
  /**
   * Does `then`, or first asks about the running workout. `next` is what would start. The running
   * one stays until the new cardio starts, so `then` gets its name, for `instead`.
   */
  const whenFree = async (next: string, then: (instead?: string) => void) => {
    try {
      const name =
        (await cardio.running())?.running.session.name ?? workout.running()?.session.name;
      if (name === undefined) then();
      else {
        const replace = () => {
          setBusy(null);
          then(name);
        };
        setBusy({ running: name, next, replace });
      }
    } catch (error) {
      addLog(`[Lifting] Could not read the running workout: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    }
  };
  /** A pool training that gets its parts while it runs. */
  const startPool = async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      const result = await swims.startEmpty(momentOf(new Date()).day);
      if (result.state === "started") navigation.navigate("Swim");
      else if (result.state === "running")
        setBusy({ running: result.name, next: "Pool", replace: () => inItsPlace(startPool) });
    } catch (error) {
      addLog(`[Lifting] Could not start the pool training: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    } finally {
      starting.current = false;
    }
  };
  /** `name` is what the sheet calls it. `replace`: Back doesn't return to the screen of Start. */
  const startCardio = async (what: StartWhat, name: string, replace = false, instead?: string) => {
    if (starting.current) return;
    starting.current = true;
    try {
      const result = await cardio.start(what, momentOf(new Date()).day);
      if (result.state === "started") {
        if (replace) goTo("CardioRun");
        else navigation.navigate("CardioRun");
      } else if (result.state === "locked") show("Not open yet");
      else if (result.state === "closed") show(result.line);
      else if (result.state === "running") {
        const again = () => startCardio(what, name, replace);
        if (result.name === instead) inItsPlace(again);
        else setBusy({ running: result.name, next: name, replace: () => inItsPlace(again) });
      }
    } catch (error) {
      addLog(`[Lifting] Could not start the cardio: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    } finally {
      starting.current = false;
    }
  };
  const discardAndStart = async (routine: Routine, how: How) => {
    setBusy(null);
    if (starting.current) return;
    starting.current = true;
    let done = "started";
    try {
      // First what the body says, so the running one stays until nothing is left to ask
      const today = momentOf(new Date()).day;
      if (isPool(routine)) {
        const rows = await swims.show(planOf(routine.parts, placeOf(routine)), today);
        const isLeft = swum(rows).some((part) => !how.easy || EASY.includes(part.part));
        if (!isLeft || (await waiting(routine, how, today))) {
          await tellSwim(routine, how, today);
          return;
        }
      } else {
        const { items } = await workout.prepare(routine, today, how.asPlanned ?? []);
        if (items.length && items.every((item) => item.kind === "out")) {
          tell(routine, items);
          return;
        }
      }
      done = "discarded";
      await discardRunning();
    } catch (error) {
      addLog(`[Lifting] Could not replace the workout: ${error}`, "ERROR");
      show(`The workout couldn’t be ${done}. Try again.`);
      return;
    } finally {
      starting.current = false;
    }
    await start(routine, how);
  };
  return {
    ...{ start, startCardio, startLift, startPool, whenFree, leftOut, busy },
    close: () => {
      setLeftOut(null);
      setBusy(null);
    },
  };
}

/** What a start asks or says. `onOther` leads to other routines. */
export function StartSheets({
  starting,
  onOther,
}: {
  starting: ReturnType<typeof useStart>;
  onOther: () => void;
}) {
  const { leftOut, close } = starting;
  return (
    <>
      <Sheet
        title="Left out today"
        open={leftOut !== null}
        onClose={close}
        footer={
          <Button
            kind="soft"
            label="Ready-made routines"
            onPress={() => {
              close();
              onOther();
            }}
          />
        }
      >
        {leftOut && <TodayList changes={leftOut.changes} items={leftOut.items} />}
      </Sheet>
      <BusySheet starting={starting} />
    </>
  );
}

function BusySheet({ starting }: { starting: ReturnType<typeof useStart> }) {
  const { colors } = useTheme();
  const navigation = useNavigation<Navigation>();
  const running = useRunning();
  const { busy, close } = starting;
  const cardio = useCardioRun(busy !== null);
  const { cards } = useSwim();
  const sets = running?.session.exercises.flatMap((e) => e.sets).filter((set) => !set.warmup) ?? [];
  const parts = cards?.filter((card) => card.of > 0) ?? [];
  const isSwim = !!running?.pool;
  // As Finish says it: under a minute in seconds, then in whole minutes
  const isShort = !!cardio && cardio.done < 60;
  const minutes = cardio?.running.steps.reduce((sum, step) => sum + step.sec, 0) ?? 0;
  const done = cardio
    ? Math.round(isShort ? cardio.done : cardio.done / 60)
    : isSwim
      ? parts.filter(allDone).length
      : sets.filter((set) => set.completedAt !== null).length;
  const all = cardio
    ? counted(Math.round(minutes / 60), "minute")
    : isSwim
      ? counted(parts.length, "part")
      : counted(sets.length, "set");
  const name = busy?.running ?? "";
  const timed = counted(done, isShort ? "second" : "minute");
  // An empty workout has no length of its own
  const did = cardio?.running.free ? timed : `${isShort ? timed : done} of ${all}`;
  // Some repeats of a part are lost too, though the part isn't counted
  const isSome = isSwim && !done && parts.some((card) => card.ticked > 0);
  const what = isSome ? "what you swam" : done === 1 ? "it" : "they";
  const lost = done || isSome ? ` If you discard ${name}, ${what} won’t be saved.` : "";
  const total = isSwim ? parts.length : sets.length;
  // A part that the body closes was added too
  const pool = running?.pool;
  const isNoneAdded = pool ? pool.parts.length === (pool.removed?.length ?? 0) : total === 0;
  const kind = isSwim ? "parts" : "exercises";
  const said =
    cardio || total > 0
      ? `You ${cardio ? "did" : "ticked"} ${did}.${lost}`
      : // The parts that can't be read may have been ticked
        isSwim && !cards && !isNoneAdded
        ? ""
        : `You haven’t ${isNoneAdded ? "added" : "ticked"} any ${kind}.`;
  return (
    <Sheet
      title={`${name} is still running`}
      open={busy !== null}
      onClose={close}
      footer={
        // Back is at the bottom, where Start was, so a second quick tap discards nothing
        <>
          <Button
            kind="danger"
            label={`Discard ${name} and start ${busy?.next ?? ""}`}
            onPress={() => busy?.replace()}
          />
          <Button
            kind="main"
            label={`Back to ${name}`}
            onPress={() => {
              close();
              navigation.navigate(cardio ? "CardioRun" : isSwim ? "Swim" : "Workout");
            }}
          />
        </>
      }
    >
      <Text style={[styles.text, { color: colors.ink }]}>{said}</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
