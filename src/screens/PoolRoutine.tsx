/** The builder of a swim or a water polo routine, and what it becomes today. */
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { waitText } from "../core/poolReady";
import { PARTS, type SwimLevel } from "../core/poolParts";
import type { Place } from "../core/poolPlace";
import type { PoolPart } from "../core/poolTypes";
import { isPool, noteFor, type PoolRoutine as Pool } from "../core/routineTypes";
import { steadyPace, swum, type Swimmer, type SwimRow } from "../core/swimNow";
import { isSpeed, withSpeedRest } from "../core/swimSpeed";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { useServices } from "../services/types";
import { FONT, SIZE, SPORT_COLOR, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { SwitchRow } from "../ui/SwitchRow";
import { useToast } from "../ui/Toast";
import { AddParts } from "./AddParts";
import { PoolVolume } from "./BuilderVolume";
import { BuilderFrame, type Opened, Opening, Problem, useEditor } from "./BuilderFrame";
import { LevelGate } from "./LevelGate";
import { Choice } from "./ChooseMuscles";
import { PoolPartRow } from "./PoolPartRow";
import {
  changeText,
  formOf,
  hasLowHands,
  noteOf,
  placeOf,
  planOf,
  sizeText,
  SPORT_NAME,
} from "./poolWords";
import { useDragRows } from "./useDragRows";
import { useFollow } from "./useFollow";

type Props = NativeStackScreenProps<LiftingStackParamList, "PoolRoutine">;
type Read = { swimmer: Swimmer; rows: SwimRow[] };

const PLACES = { "Public pool": "alone", "Team training": "team" } as const;
const PLACE_NAMES = Object.keys(PLACES) as (keyof typeof PLACES)[];
const GOALS = ["Endurance", "Speed"] as ("Endurance" | "Speed")[];

/** With a water polo part it is water polo, and its folder follows until the person chooses one. */
function withParts(routine: Pool, parts: PoolPart[], first: Pool["sport"]): Partial<Pool> {
  const sport = parts.some(({ part }) => PARTS[part].sport === "polo") ? "polo" : first;
  const isOurs = routine.folder === SPORT_NAME[routine.sport];
  return { parts, sport, ...(isOurs && { folder: SPORT_NAME[sport] }) };
}

export function PoolRoutine(props: Props) {
  const { sport, routineId, start } = props.route.params;
  const empty = (): Pool => ({
    id: newUuid(),
    name: "",
    folder: SPORT_NAME[sport],
    sport,
    place: "team",
    parts: [],
  });
  return (
    <Screen>
      <Opening
        first={routineId === undefined ? (start ? { start } : {}) : { routineId }}
        isOne={isPool}
        empty={empty}
        onClose={props.navigation.goBack}
      >
        {(opened) => <Editor {...props} opened={opened} />}
      </Opening>
    </Screen>
  );
}

function Editor({ navigation, opened }: Props & { opened: Opened<Pool> }) {
  const inPlan = useInPlan(opened.routine.id);
  const editor = useEditor(navigation, opened, inPlan);
  const { routine, isSaved, now, change } = editor;
  const { sport, parts } = routine;
  const follow = useFollow(editor.scroll, parts);
  const drag = useDragRows(follow);
  // Only a ready-made one needs your level. In an empty or an own one the shortest is taken while
  // nobody has said one, as in the running training
  const Gate = opened.routine.parts.length && !opened.isSaved ? LevelGate : Fragment;
  return (
    <BuilderFrame
      editor={editor}
      title={`${isSaved ? "Edit" : "New"} pool routine`}
      canSave={parts.length > 0}
      folders={Object.values(SPORT_NAME)}
      onScroll={(y) => {
        follow.onScroll(y);
        drag.onScroll();
      }}
      room={follow.room}
      held={drag.active}
      line={<View testID="sport" style={[styles.sport, { backgroundColor: SPORT_COLOR[sport] }]} />}
    >
      <View style={styles.inside}>
        <Gate>
          <Parts
            routine={routine}
            follow={follow}
            drag={drag}
            place={placeOf(routine)}
            onPlace={(place) => change({ place })}
            onGoal={(goal, level) =>
              change({
                goal,
                ...(goal && {
                  parts: now.current.parts.map((part) => withSpeedRest(part, level)),
                }),
              })
            }
            sport={opened.routine.sport}
            onParts={(next) =>
              change(withParts(now.current, next(now.current.parts), opened.routine.sport))
            }
          />
        </Gate>
        <SwitchRow label="In your plan" on={inPlan.on} onPress={inPlan.flip} />
      </View>
    </BuilderFrame>
  );
}

/** For a plan that is made here. */
const DAYS_A_WEEK = 3;

/** Whether the routine is in your plan. A change counts once the routine is saved. */
function useInPlan(id: string) {
  const { plan: plans } = useServices();
  const [was, setWas] = useState(false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  useEffect(() => {
    plans.read().then(
      (plan) => setWas(!!plan?.order.includes(id)),
      (error: unknown) => addLog(`[Lifting] Could not read your plan: ${error}`, "ERROR"),
    );
  }, [plans, id]);
  const on = chosen ?? was;
  const save = async () => {
    const plan = (await plans.read()) ?? {
      start: momentOf(new Date()).day,
      order: [],
      daysPerWeek: DAYS_A_WEEK,
      mode: "in-order" as const,
      weekday: {},
    };
    const others = plan.order.filter((each) => each !== id);
    await plans.write({ ...plan, order: on ? [...others, id] : others });
  };
  return { on, changed: on !== was, flip: () => setChosen(!on), save };
}

/** What the plan becomes today, read again after each change. `null` until the first answer. */
function useToday(parts: PoolPart[], place: Place) {
  const { swims } = useServices();
  const [read, setRead] = useState<Read | null>(null);
  const [isBroken, setBroken] = useState(false);
  const [tries, setTries] = useState(0);
  const today = momentOf(new Date()).day;
  useFocusEffect(
    useCallback(() => {
      let gone = false;
      Promise.all([swims.swimmer(today), swims.show(planOf(parts, place), today)]).then(
        ([swimmer, rows]) => {
          if (gone) return;
          setRead({ swimmer, rows });
          setBroken(false);
        },
        (error: unknown) => {
          addLog(`[Lifting] Could not show the pool routine for today: ${error}`, "ERROR");
          if (!gone) setBroken(true);
        },
      );
      return () => {
        gone = true;
      };
      // `tries` only reads again
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [swims, parts, place, today, tries]),
  );
  return { read, retry: isBroken ? () => setTries(tries + 1) : null };
}

function Parts(p: {
  routine: Pool;
  /** Its parts are offered first, also after one of the other sport was added. */
  sport: Pool["sport"];
  follow: ReturnType<typeof useFollow>;
  drag: ReturnType<typeof useDragRows>;
  place: Place;
  onPlace: (place: Place) => void;
  onGoal: (goal: Pool["goal"], level: SwimLevel) => void;
  /** Gets the parts as they are by then. */
  onParts: (next: (parts: PoolPart[]) => PoolPart[]) => void;
}) {
  const { routine, sport, place, onParts } = p;
  const { parts, source } = routine;
  const { colors } = useTheme();
  const { show } = useToast();
  const { read, retry } = useToday(parts, place);
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  /** Of the rows, by their key. */
  const heights = useRef(new Map<string, number>());
  if (!read) {
    return (
      retry && (
        <>
          <Problem text="The routine couldn’t be opened." />
          <Button kind="soft" label="Try again" onPress={retry} />
        </>
      )
    );
  }
  const { swimmer, rows } = read;
  const { poolMeters, level, pace } = swimmer;
  const wait = waitText(routine, swimmer.body, swimmer.comeback);
  const changes = parts.length && !wait ? changeText(rows) : "";
  const lowHands = hasLowHands(swimmer);
  const note = noteFor(routine);
  const formed = (part: PoolPart) => formOf(part, place, poolMeters, level);

  const openOnly = (index: number | null) => {
    setOpenRow(index);
    p.follow.reset();
    p.drag.rest();
  };
  const move = (index: number, by: -1 | 1) => {
    const part = parts[index]!;
    p.drag.rest();
    if (openRow === index) {
      // It goes past its neighbor
      p.follow.move(by * (heights.current.get(keys[index + by]!) ?? 0));
      setOpenRow(index + by);
    } else openOnly(null); // Moved by the action of its handle
    onParts((old) => old.toSpliced(index, 1).toSpliced(index + by, 0, old[index]!));
    AccessibilityInfo.announceForAccessibility(
      `${formed(part).name}, ${index + by + 1} of ${parts.length}`,
    );
  };
  const remove = (index: number) => {
    const part = parts[index]!;
    onParts((old) => old.toSpliced(index, 1));
    openOnly(null);
    show(`${formed(part).name} removed.`, {
      undo: () => {
        openOnly(null);
        onParts((old) => old.toSpliced(index, 0, part));
      },
    });
  };
  const keys = keysOf(parts);
  const dragRows = () =>
    keys.map((key) => ({ height: heights.current.get(key) ?? 0, group: null }));
  const drop = (order: number[]) => {
    setOpenRow((open) => (open === null ? null : order.indexOf(open)));
    onParts((old) => order.map((from) => old[from]!));
  };
  return (
    <>
      {parts.length > 0 && rows.length > 0 && (
        <Text style={[styles.size, { color: colors.ink }]}>{sizeText(rows, pace)}</Text>
      )}
      {wait !== "" && <Text style={[styles.text, { color: colors.redInk }]}>{wait}</Text>}
      {changes !== "" && <Text style={[styles.text, { color: colors.ink }]}>{changes}</Text>}
      {note !== "" && <Text style={[styles.text, { color: colors.ink }]}>{note}</Text>}
      <Choice
        names={PLACE_NAMES}
        chosen={PLACE_NAMES.find((name) => PLACES[name] === place)!}
        onChoose={(name) => p.onPlace(PLACES[name])}
      />
      <Choice
        names={GOALS}
        chosen={routine.goal === "speed" ? "Speed" : "Endurance"}
        onChoose={(name) => p.onGoal(name === "Speed" ? "speed" : undefined, level)}
      />
      {routine.goal === "speed" && !parts.some(isSpeed) && (
        <Text style={[styles.text, { color: colors.ink2 }]}>
          Speed needs a part of up to 50 m at 90 or 100%.
        </Text>
      )}
      {swum(rows).length > 0 && parts.length > 0 && (
        <PoolVolume parts={swum(rows)} pace={steadyPace(pace)} />
      )}
      {source && parts.length > 0 && (
        <Text style={[styles.source, { color: colors.ink2 }]}>{source}</Text>
      )}
      <View>
        {parts.map((part, index) => (
          <PoolPartRow
            key={keys[index]}
            part={part}
            place={place}
            poolMeters={poolMeters}
            level={level}
            today={rows[index]}
            note={noteOf(rows, index, formed(part).part)}
            lowHands={lowHands}
            open={openRow === index}
            onToggle={() => {
              Keyboard.dismiss();
              openOnly(openRow === index ? null : index);
            }}
            onChange={(next) =>
              onParts((old) => {
                const was = old[index]!;
                const now = next(was);
                // Made fast or longer by hand, it needs another rest
                const isNew = !isSpeed(was) || was.meters !== now.meters;
                const isFull = routine.goal === "speed" && isNew;
                return old.with(index, isFull ? withSpeedRest(now, level, was) : now);
              })
            }
            drag={{
              ...p.drag.look(index, keys[index]!),
              onStart: (dy) =>
                p.drag.start(
                  {
                    index,
                    keys,
                    rows: dragRows,
                    // Another one stays open: without it the list is shorter, and the row leaves the finger
                    onStart: () => openRow === index && openOnly(null),
                    onDrop: drop,
                  },
                  dy,
                ),
              onMove: (dy, y) => p.drag.move(index, dy, y),
              onEnd: (canceled) => p.drag.end(index, canceled),
            }}
            onUp={index > 0 ? () => move(index, -1) : null}
            onDown={index < parts.length - 1 ? () => move(index, 1) : null}
            onRemove={() => remove(index)}
            onPlace={({ height }) => {
              heights.current.set(keys[index]!, height);
              p.drag.onPlace();
            }}
          />
        ))}
      </View>
      <Button
        kind={parts.length ? "soft" : "main"}
        icon="plus"
        label="Add parts"
        onPress={() => {
          Keyboard.dismiss();
          // Its drawing would go on under the sheet
          openOnly(null);
          setAdding(true);
        }}
      />
      <AddParts
        sport={sport}
        parts={parts}
        place={place}
        swimmer={swimmer}
        open={adding}
        onClose={() => setAdding(false)}
        onAdd={(part) =>
          onParts((old) => [...old, routine.goal === "speed" ? withSpeedRest(part, level) : part])
        }
      />
    </>
  );
}

/** The same part can be there twice. */
function keysOf(parts: PoolPart[]): string[] {
  const seen = new Map<string, number>();
  return parts.map(({ part }) => {
    const times = seen.get(part) ?? 0;
    seen.set(part, times + 1);
    return `${part} ${times}`;
  });
}

const styles = StyleSheet.create({
  sport: { height: 4 },
  inside: { gap: 12, marginTop: 12 },
  size: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  source: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
