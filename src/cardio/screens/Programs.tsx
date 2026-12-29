/** The programs of a machine, and one of them with its week and one button. */
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useTaps } from "../../screens/ChangeSheets";
import { useServices } from "../../services/types";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { DOOR, hidden, type Machine, planOpen, PROGRAMS, programById, sessionById } from "../core";
import { WHY } from "../core/words";
import { dayNumber, forRules } from "../services/record";
import type { PlanView } from "../services/types";
import { Note, Page, Row } from "./parts";
import { usePlanChange } from "./usePlanChange";
import { today } from "./words";

export function Programs(p: {
  machine: Machine;
  onBack: () => void;
  onProgram: (id: string) => void;
}) {
  const { cardio } = useServices();
  const [rows, setRows] = useState<{ id: string; name: string; right: string }[]>([]);
  useEffect(() => {
    void Promise.all([cardio.you(), cardio.list(), cardio.doors(today())]).then(
      ([you, log, doors]) => {
        const opening = {
          log: forRules(log),
          today: dayNumber(today()),
          me: you.me,
          opened: you.opened,
          plan: you.plan,
        };
        setRows(
          Object.values(PROGRAMS)
            .filter((one) => one.machine === p.machine && !hidden.has(one.id))
            .map(({ id, name, weeks }) => ({
              id,
              name,
              right:
                you.plan?.id === id
                  ? "Your plan"
                  : (doors[id]?.ok ?? planOpen(id, opening))
                    ? `${weeks.length} weeks`
                    : "Not open yet",
            })),
        );
      },
    );
  }, [cardio, p.machine]);
  return (
    <>
      <BackBar title="Ready-made plans" onBack={p.onBack} />
      <Page>
        <View>
          {rows.map((row) => (
            <Row
              key={row.id}
              label={row.name}
              right={row.right}
              onPress={() => p.onProgram(row.id)}
            />
          ))}
        </View>
      </Page>
    </>
  );
}

type PageProps = {
  id: string;
  onBack: () => void;
  /** On to the workout of the plan, where Start is. */
  onUsed: () => void;
};

/** The page of a plan. One that isn't open yet shows the plan that leads to it in its place. */
export function ProgramPage(p: PageProps) {
  const [id, setId] = useState(p.id);
  const onBack = id === p.id ? p.onBack : () => setId(p.id);
  return <PlanPage key={id} {...p} id={id} onBack={onBack} onLead={setId} />;
}

function PlanPage(p: PageProps & { onLead: (id: string) => void }) {
  const { cardio } = useServices();
  const { isTooSoon, wait } = useTaps();
  const plans = usePlanChange();
  const [plan, setPlan] = useState<PlanView | null | undefined>(undefined);
  const [open, setOpen] = useState(true);
  const [lead, setLead] = useState<{ lead: string | null; line: string } | null>(null);
  const program = programById(p.id);
  const load = useCallback(async () => {
    const [mine, you, log, doors] = await Promise.all([
      cardio.plan(today()),
      cardio.you(),
      cardio.list(),
      cardio.doors(today()),
    ]);
    const opening = {
      log: forRules(log),
      today: dayNumber(today()),
      me: you.me,
      opened: you.opened,
      plan: you.plan,
    };
    /* a distance plan has a door of its own, and the way to the plan that leads to it */
    const gate = mine?.id === p.id ? null : doors[p.id];
    const lead = gate && !gate.ok ? gate : null;
    return {
      open: gate?.ok ?? planOpen(p.id, opening),
      lead,
      plan: mine?.id === p.id ? mine : null,
    };
  }, [cardio, p.id]);
  const set = useCallback((found: Awaited<ReturnType<typeof load>>) => {
    setOpen(found.open);
    setLead(found.lead);
    setPlan(found.plan);
  }, []);
  const read = () => load().then(set);
  useEffect(() => {
    const look = () => void load().then(set);
    look();
    return cardio.onChange(look);
  }, [cardio, load, set]);

  /** A finished plan offers the one after it. It is never taken without a tap. */
  const after = plan?.over && plan.then ? programById(plan.then) : undefined;
  const rows = plan?.workouts ?? program.weeks[0]!.s.map((id) => ({ id, done: false }));
  /** The button changes under the finger, so the second of two taps would take it back. */
  const tap = (work: () => void) => {
    if (isTooSoon()) return;
    wait();
    work();
  };
  const follow = (id: string) => tap(() => plans.follow(id, p.onUsed));
  const needs =
    lead?.line ??
    program.needs?.text ??
    sessionById(program.weeks[0]!.s[0]!).needs?.text ??
    "After six easy workouts";
  return (
    <>
      <BackBar title={program.name} onBack={p.onBack} />
      <Page
        foot={
          plan === undefined ? undefined : after ? (
            <>
              <Note>{WHY.planDone(program.name, after.name)}</Note>
              <Button kind="main" label="Use this plan" onPress={() => follow(after.id)} />
            </>
          ) : plan ? (
            <>
              {plan.over && <Note>{WHY.planDone(program.name, null)}</Note>}
              <Button
                kind="soft"
                label="Stop this plan"
                onPress={() => tap(() => plans.stop(read))}
              />
            </>
          ) : (
            <>
              {!open && <Note>{`Not open yet. ${needs}`}</Note>}
              <Button
                kind="main"
                label={lead?.lead ? DOOR.button(programById(lead.lead).name) : "Use this plan"}
                disabled={!open && !lead?.lead}
                onPress={() => (lead?.lead ? tap(() => p.onLead(lead.lead!)) : follow(p.id))}
              />
            </>
          )
        }
      >
        <Note>{program.line}</Note>
        <Note>{plan ? `Week ${plan.week} of ${program.weeks.length}` : "Week 1"}</Note>
        <View>
          {rows.map((row, i) => {
            const session = sessionById(row.id);
            return (
              <View key={i}>
                <Note>{`${session.name}, ${Math.round(session.min)} min${row.done ? ", done" : ""}`}</Note>
              </View>
            );
          })}
        </View>
      </Page>
    </>
  );
}
