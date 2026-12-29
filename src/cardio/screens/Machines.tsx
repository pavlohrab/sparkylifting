/** The six machines, the page of one, and all its workouts. */
import { useCallback, useEffect, useState } from "react";
import { addLog } from "../../log";
import { useTaps } from "../../screens/ChangeSheets";
import { CardioList } from "../../screens/CardioList";
import { ReadyRow } from "../../screens/ReadyRow";
import { useServices } from "../../services/types";
import { View } from "react-native";
import { BackBar } from "../../ui/BackBar";
import { NotOpened } from "../../ui/NotOpened";
import { Sheet } from "../../ui/Sheet";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { useToast } from "../../ui/Toast";
import {
  easyId,
  LENGTHS,
  type Length,
  type Machine,
  programById,
  isDoor,
  SESSIONS,
  sessionById,
} from "../core";
import { WHY } from "../core/words";
import { forRules } from "../services/record";
import type { Session } from "../core/types";
import type { CardioServices, Offer, PlanView, StartWhat } from "../services/types";
import { Note, Page, Row, Shape, SmallShape } from "./parts";
import { planShape } from "./planWords";
import { PlanRows } from "./Programs";
import { usePlanChange } from "./usePlanChange";
import { machineName, today } from "./words";

export function Machines(p: { onBack: () => void; onMachine: (machine: Machine) => void }) {
  return (
    <>
      <BackBar title="Cardio" onBack={p.onBack} />
      <Page>
        <View>
          <CardioList onChoose={p.onMachine} />
        </View>
      </Page>
    </>
  );
}

type Shown = {
  offer: Offer;
  /** The workout on the page, or null when a pain leaves nothing. */
  id: string | null;
  /** The lengths that start as they say today, where the workout is a plain easy one. */
  lengths: { length: number; min: number }[];
  /** The one of them that starts now. */
  lit: number | undefined;
  /** The plan of this machine, when it is finished. */
  done: PlanView | null;
  /** The length that the rules give. */
  own: number | null;
  /** The plan that is followed on this machine. */
  mine: PlanView | null;
  /** Whether All workouts has one. The stairs have none at the start. */
  hasWorkouts: boolean;
};

export function MachinePage(p: {
  machine: Machine;
  /** One workout from All workouts. Without it the suggested one. */
  id: string | undefined;
  onBack: () => void;
  onStart: (what: StartWhat, name: string) => void;
  /** Without a workout the routine follows the suggested one. */
  onSave: (workout: string | undefined) => void;
  onPlan: (id: string) => void;
  onAll: () => void;
}) {
  const { cardio } = useServices();
  const { machine } = p;
  const [shown, setShown] = useState<Shown | null>(null);
  const [asking, setAsking] = useState(false);
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const plans = usePlanChange();
  const load = useCallback(async (): Promise<Shown> => {
    // A picked workout is shown as it starts today
    const [offer, plan] = await Promise.all([
      cardio.today(today(), machine, p.id),
      cardio.plan(today()),
    ]);
    const mine = plan && programById(plan.id).machine === machine ? plan : null;
    const done = mine?.over ? mine : null;
    const yours = mine && !mine.over && !p.id ? mine : null;
    if (p.id)
      return {
        offer,
        id: p.id,
        lengths: [],
        lit: undefined,
        own: null,
        done,
        mine: yours,
        hasWorkouts: false,
      };
    const suggested = await cardio.suggest(today(), machine);
    const id =
      offer.state === "offer"
        ? offer.session.id
        : offer.state === "closed"
          ? null
          : suggested.first;
    const hasWorkouts = (await openWorkouts(cardio, machine)).length > 0;
    const log = forRules(await cardio.list());
    // The suggested length stands between them, so that there is a way back to it after a tap
    const own = suggested.length;
    const all = [...new Set([...LENGTHS, own ?? 10])].sort((a, b) => a - b);
    const ids = all.map((n) => easyId(machine, log, n));
    // Where the body allows only less, a longer one isn't offered
    const fits = await Promise.all(
      ids.map(async (each) => {
        if (!each || !id || mine || machine === "run") return false;
        const got = await cardio.today(today(), machine, each);
        return got.state === "offer" && got.min >= sessionById(each).min;
      }),
    );
    // The very first one on the stairs has 9 minutes, so a chip says what its workout has
    const lengths = all.flatMap((length, i) =>
      fits[i] ? [{ length, min: Math.round(sessionById(ids[i]!).min) }] : [],
    );
    const lit =
      lengths.find(({ length }) => easyId(machine, log, length) === id) ??
      lengths.find(({ min }) => offer.state === "offer" && offer.min === min);
    return { offer, id, lengths, lit: lit?.length, own, done, mine: yours, hasWorkouts };
  }, [cardio, machine, p.id]);
  const [isUnread, setUnread] = useState(false);
  const read = useCallback(
    () =>
      load().then(
        (found) => {
          setUnread(false);
          setShown(found);
        },
        (error: unknown) => {
          addLog(`[Cardio] Could not read the machine: ${error}`, "ERROR");
          setUnread(true);
        },
      ),
    [load],
  );
  // Also after an Undo in a toast
  useEffect(() => {
    void read();
    return cardio.onChange(() => void read());
  }, [cardio, read]);

  const offer = shown?.offer;
  const session =
    offer?.state === "offer" ? offer.session : !p.id && shown?.id ? sessionById(shown.id) : null;
  // Why it is easier, or another one than last time, or nothing
  const line = offer?.state === "offer" ? offer.line || (offer.why ?? "") : "";
  const can = offer?.state === "offer" && offer.can;
  const min = session ? Math.round(session.steps.reduce((a, s) => a + s.sec, 0) / 60) : 0;
  const injury = offer?.state === "offer" && offer.injury;
  const done = p.id ? null : shown?.done;
  /** A button that goes or changes under the finger takes no second tap. */
  const tap = (work: () => void) => {
    if (isTooSoon()) return;
    wait();
    work();
  };
  const change = (work: Promise<unknown>) =>
    void work.then(read, (error: unknown) => {
      addLog(`[Cardio] Could not change the machine: ${error}`, "ERROR");
      show("That couldn’t be changed. Try again.");
    });
  const asPlanned = () =>
    change(cardio.doAsPlanned((offer?.state === "offer" && offer.asked) || session!.id, today()));
  // Where another workout stands in place of the picked one, its own name says which
  const isOwn = !!p.id && session?.name === SESSIONS[p.id]!.name;
  /** An easy day takes the stairs to the treadmill, which has to be said. */
  const what = ({ name, machine: on }: Session) =>
    on !== machine && on !== "timer"
      ? `${name} on the ${machineName(on).toLowerCase()}`
      : isOwn
        ? machineName(machine)
        : name;
  return (
    <>
      <BackBar title={p.id ? SESSIONS[p.id]!.name : machineName(machine)} onBack={p.onBack} />
      <Page
        foot={
          session && (
            <>
              {line !== "" && <Note>{line}</Note>}
              {can && (
                <Button
                  kind="quiet"
                  label={injury ? "Do it anyway" : "Do as planned"}
                  onPress={() => tap(injury ? () => setAsking(true) : asPlanned)}
                />
              )}
              <Button kind="soft" label="Save as routine" onPress={() => p.onSave(p.id)} />
              <Button
                kind="main"
                label="Start"
                onPress={() => p.onStart(p.id ? { id: p.id } : { machine }, session.name)}
              />
            </>
          )
        }
      >
        {isUnread && <NotOpened text="The workout couldn’t be opened." again={() => void read()} />}
        {offer?.state === "closed" && (
          <>
            <Note>{offer.line}</Note>
            {!isDoor(offer.line) && (
              <Button
                kind="soft"
                label="A doctor said yes"
                onPress={() => change(cardio.doctorSaidYes())}
              />
            )}
          </>
        )}
        {done && (
          <>
            <Note>{WHY.planDone(done.name, done.then ? programById(done.then).name : null)}</Note>
            {done.then && (
              <Button
                kind="soft"
                label="Use this plan"
                onPress={() => tap(() => plans.follow(done.then!, read))}
              />
            )}
          </>
        )}
        {session && (
          <>
            <Shape steps={session.steps} />
            <Note>{`${what(session)}, ${min} min`}</Note>
            {machine === "run" && !p.id && !shown?.mine && !done && (
              <Note>{`You have no plan, so this is from “${programById("run").name}”.`}</Note>
            )}
          </>
        )}
        {shown?.mine && (
          <ReadyRow
            name={shown.mine.name}
            label={`Your plan, ${shown.mine.name}, week ${shown.mine.week} of ${shown.mine.weeks}`}
            line={`Your plan, week ${shown.mine.week} of ${shown.mine.weeks}`}
            picture={
              <SmallShape steps={planShape(programById(shown.mine.id))} at={shown.mine.week - 1} />
            }
            onPress={() => p.onPlan(shown.mine!.id)}
          />
        )}
        {!!shown?.lengths.length && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {shown.lengths.map(({ length, min }) => (
              <Chip
                key={length}
                label={`${min} min`}
                on={shown.lit === length}
                onPress={() =>
                  change(
                    cardio.setLength(machine, length === shown.own ? null : (length as Length)),
                  )
                }
              />
            ))}
          </View>
        )}
        {shown && !p.id && (
          <View>
            {shown.hasWorkouts && <Row label="All workouts" onPress={p.onAll} />}
            <PlanRows machine={machine} onPlan={p.onPlan} />
          </View>
        )}
      </Page>
      <Sheet
        title={session?.name ?? ""}
        open={asking}
        onClose={() => setAsking(false)}
        footer={
          // The safe one is at the bottom, and `tap` takes no second quick tap
          <>
            <Button
              kind="danger"
              label="Do it anyway"
              onPress={() =>
                tap(() => {
                  setAsking(false);
                  asPlanned();
                })
              }
            />
            <Button kind="soft" label="Not today" onPress={() => tap(() => setAsking(false))} />
          </>
        }
      >
        <Note>{line}</Note>
      </Sheet>
    </>
  );
}

/** Every workout of a machine that is open today. The weeks of a plan are on the page of the plan. */
export async function openWorkouts(cardio: CardioServices, machine: Machine): Promise<string[]> {
  const ids = Object.values(SESSIONS)
    .filter((s) => s.machine === machine && !/(-w\d+(-?[a-z])?|-\d+[a-z])$|-mini/.test(s.id))
    .map((s) => s.id);
  const locked = await cardio.locked(today(), ids);
  return ids.filter((id) => !locked.includes(id));
}

export function AllWorkouts(p: {
  machine: Machine;
  onBack: () => void;
  onWorkout: (id: string) => void;
}) {
  const { cardio } = useServices();
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => void openWorkouts(cardio, p.machine).then(setIds), [cardio, p.machine]);
  return (
    <>
      <BackBar title={`All workouts, ${machineName(p.machine).toLowerCase()}`} onBack={p.onBack} />
      <Page>
        <View>
          {ids.map((id) => (
            <ReadyRow
              key={id}
              name={sessionById(id).name}
              {...(sessionById(id).line && { line: sessionById(id).line! })}
              more={`${Math.round(sessionById(id).min)} min`}
              picture={<SmallShape steps={sessionById(id).steps} />}
              onPress={() => p.onWorkout(id)}
            />
          ))}
        </View>
      </Page>
    </>
  );
}
