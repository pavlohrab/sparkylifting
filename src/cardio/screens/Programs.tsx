/** The programs of a machine, and one of them with its week and one button. */
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { addLog } from "../../log";
import { useTaps } from "../../screens/ChangeSheets";
import { useServices } from "../../services/types";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { useToast } from "../../ui/Toast";
import { type Machine, planOpen, PROGRAMS, programById, sessionById } from "../core";
import { WHY } from "../core/words";
import { dayNumber } from "../services/record";
import type { PlanView } from "../services/types";
import { Note, Page, Row } from "./parts";
import { today } from "./words";

export function Programs(p: {
  machine: Machine;
  onBack: () => void;
  onProgram: (id: string) => void;
}) {
  const { cardio } = useServices();
  const [rows, setRows] = useState<{ id: string; name: string; right: string }[]>([]);
  useEffect(() => {
    void Promise.all([cardio.you(), cardio.list()]).then(([you, log]) => {
      const opening = {
        log,
        today: dayNumber(today()),
        me: you.me,
        opened: you.opened,
        plan: you.plan,
      };
      setRows(
        Object.values(PROGRAMS)
          .filter((one) => one.machine === p.machine)
          .map(({ id, name, weeks }) => ({
            id,
            name,
            right:
              you.plan?.id === id
                ? "Your plan"
                : planOpen(id, opening)
                  ? `${weeks.length} weeks`
                  : "Not open yet",
          })),
      );
    });
  }, [cardio, p.machine]);
  return (
    <>
      <BackBar title="Programs" onBack={p.onBack} />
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

export function ProgramPage(p: {
  id: string;
  onBack: () => void;
  /** On to the workout of the plan, where Start is. */
  onUsed: () => void;
}) {
  const { cardio } = useServices();
  const { show } = useToast();
  const { isTooSoon, wait } = useTaps();
  const [plan, setPlan] = useState<PlanView | null | undefined>(undefined);
  const [open, setOpen] = useState(true);
  const program = programById(p.id);
  const load = useCallback(async () => {
    const [mine, you, log] = await Promise.all([cardio.plan(today()), cardio.you(), cardio.list()]);
    const opening = {
      log,
      today: dayNumber(today()),
      me: you.me,
      opened: you.opened,
      plan: you.plan,
    };
    return { open: planOpen(p.id, opening), plan: mine?.id === p.id ? mine : null };
  }, [cardio, p.id]);
  const set = useCallback((found: { open: boolean; plan: PlanView | null }) => {
    setOpen(found.open);
    setPlan(found.plan);
  }, []);
  const read = () => load().then(set);
  useEffect(() => void load().then(set), [load, set]);

  /** A finished plan offers the one after it. It is never taken without a tap. */
  const after = plan?.over && plan.then ? programById(plan.then) : undefined;
  const rows = plan?.workouts ?? program.weeks[0]!.s.map((id) => ({ id, done: false }));
  /** The button changes under the finger, so the second of two taps would take it back. */
  const tap = (work: () => Promise<unknown>, then: () => unknown) => {
    if (isTooSoon()) return;
    wait();
    void work().then(then, (error: unknown) => {
      addLog(`[Cardio] Could not change the plan: ${error}`, "ERROR");
      show("That couldn’t be changed. Try again.");
    });
  };
  const follow = (id: string) => tap(() => cardio.follow(id), p.onUsed);
  const needs =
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
                onPress={() => tap(() => cardio.stopPlan(), read)}
              />
            </>
          ) : (
            <>
              {!open && <Note>{`Not open yet. ${needs}`}</Note>}
              <Button
                kind="main"
                label="Use this plan"
                disabled={!open}
                onPress={() => follow(p.id)}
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
                <Note>{`${session.name}, ${session.min} min${row.done ? ", done" : ""}`}</Note>
              </View>
            );
          })}
        </View>
      </Page>
    </>
  );
}
