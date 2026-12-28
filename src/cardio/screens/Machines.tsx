/** The six machines, the page of one, and all its workouts. */
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { easyId, LENGTHS, type Length, type Machine, SESSIONS, sessionById } from "../core";
import type { Offer, StartWhat } from "../services/types";
import { useCardio } from "./context";
import { Note, Page, Row, Shape } from "./parts";
import { MACHINES, machineName, today } from "./words";

export function Machines(p: { onBack: () => void; onMachine: (machine: Machine) => void }) {
  return (
    <>
      <BackBar title="Cardio" onBack={p.onBack} />
      <Page>
        <View>
          {MACHINES.map(([machine, name]) => (
            <Row key={machine} label={name} onPress={() => p.onMachine(machine)} />
          ))}
        </View>
      </Page>
    </>
  );
}

type Shown = {
  offer: Offer;
  /** The workout on the page, or null when a pain leaves nothing. */
  id: string | null;
  /** The chosen length, where the workout is a plain easy one. */
  len: Length | null;
};

export function MachinePage(p: {
  machine: Machine;
  /** One workout from All workouts. Without it the suggested one. */
  id: string | undefined;
  onBack: () => void;
  onStart: (what: StartWhat) => void;
  onPrograms: () => void;
  onAll: () => void;
}) {
  const cardio = useCardio();
  const { machine } = p;
  const [shown, setShown] = useState<Shown | null>(null);
  const load = useCallback(async (): Promise<Shown> => {
    const offer = await cardio.today(today(), machine);
    if (p.id) return { offer, id: p.id, len: null };
    const id =
      offer.state === "offer"
        ? offer.session.id
        : offer.state === "closed"
          ? null
          : (await cardio.suggest(today(), machine)).first;
    const [you, log] = await Promise.all([cardio.you(), cardio.list()]);
    const len = LENGTHS.find((n) => id && easyId(machine, log, you.len, n) === id) ?? null;
    return { offer, id, len };
  }, [cardio, machine, p.id]);
  const read = () => load().then(setShown);
  useEffect(() => void load().then(setShown), [load]);

  const offer = shown?.offer;
  const session =
    !p.id && offer?.state === "offer" ? offer.session : shown?.id ? sessionById(shown.id) : null;
  const line = !p.id && offer?.state === "offer" ? offer.line : "";
  const can = !p.id && offer?.state === "offer" && offer.can;
  const min = session ? Math.round(session.steps.reduce((a, s) => a + s.sec, 0) / 60) : 0;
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
                  label="Do as planned"
                  onPress={() => void cardio.doAsPlanned(session.id, today()).then(read)}
                />
              )}
              <Button
                kind="main"
                label="Start"
                onPress={() => p.onStart(p.id ? { id: p.id } : { machine })}
              />
            </>
          )
        }
      >
        {offer?.state === "closed" && (
          <>
            <Note>{offer.line}</Note>
            <Button
              kind="soft"
              label="A doctor said yes"
              onPress={() => void cardio.doctorSaidYes().then(read)}
            />
          </>
        )}
        {session && (
          <>
            <Shape steps={session.steps} />
            <Note>{`${p.id ? machineName(machine) : session.name}, ${min} min`}</Note>
          </>
        )}
        {shown?.len && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {LENGTHS.map((n) => (
              <Chip
                key={n}
                label={`${n} min`}
                on={shown.len === n}
                onPress={() => void cardio.setLength(machine, n).then(read)}
              />
            ))}
          </View>
        )}
        {shown && !p.id && (
          <View>
            <Row label="Programs" onPress={p.onPrograms} />
            <Row label="All workouts" onPress={p.onAll} />
          </View>
        )}
      </Page>
    </>
  );
}

export function AllWorkouts(p: {
  machine: Machine;
  onBack: () => void;
  onWorkout: (id: string) => void;
}) {
  const cardio = useCardio();
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    // The weeks of a plan are on the page of the plan
    const all = Object.values(SESSIONS).filter(
      (s) => s.machine === p.machine && !/(-w\d+(-?[a-z])?|-\d+[a-z])$|-mini/.test(s.id),
    );
    void cardio
      .locked(
        today(),
        all.map((s) => s.id),
      )
      .then((locked) => setIds(all.map((s) => s.id).filter((id) => !locked.includes(id))));
  }, [cardio, p.machine]);
  return (
    <>
      <BackBar title={`All workouts, ${machineName(p.machine).toLowerCase()}`} onBack={p.onBack} />
      <Page>
        <View>
          {ids.map((id) => (
            <Row
              key={id}
              label={sessionById(id).name}
              right={`${sessionById(id).min} min`}
              onPress={() => p.onWorkout(id)}
            />
          ))}
        </View>
      </Page>
    </>
  );
}
