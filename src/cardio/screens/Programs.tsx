/** The plans of a machine, and one of them with its week and one button. */
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "../../log";
import { ReadyRow } from "../../screens/ReadyRow";
import { useTaps } from "../../screens/ChangeSheets";
import { useServices } from "../../services/types";
import { FONT, SIZE, useTheme } from "../../theme";
import { BackBar } from "../../ui/BackBar";
import { Button } from "../../ui/Button";
import { type Machine, planOpen, type Program, PROGRAMS, programById, sessionById } from "../core";
import { WHY } from "../core/words";
import { dayNumber, forRules } from "../services/record";
import type { PlanView, Record_, You } from "../services/types";
import { Heading, Note, Page, Shape, SmallShape } from "./parts";
import { planFacts, planShape } from "./planWords";
import { usePlanChange } from "./usePlanChange";
import { today } from "./words";

type PlanRowView = { program: Program; more: string };

/** The plans of a machine as rows. Yours stands above them, on the page of the machine. */
export function PlanRows(p: { machine: Machine; onPlan: (id: string) => void }) {
  const { cardio } = useServices();
  const [rows, setRows] = useState<PlanRowView[]>([]);
  useEffect(() => {
    const look = () =>
      void Promise.all([cardio.you(), cardio.list(), cardio.plan(today())]).then(
        ([you, log, mine]) => {
          const opening = openingOf(you, log);
          setRows(
            Object.values(PROGRAMS)
              .filter((one) => one.machine === p.machine && (one.id !== mine?.id || mine.over))
              .map((program) => ({
                program,
                more:
                  program.id === mine?.id
                    ? "Done"
                    : planOpen(program.id, opening)
                      ? planFacts(program)
                      : `Not open yet. ${needsOf(program)}`,
              })),
          );
        },
        (error: unknown) => addLog(`[Cardio] Could not read the plans: ${error}`, "ERROR"),
      );
    look();
    return cardio.onChange(look);
  }, [cardio, p.machine]);
  if (!rows.length) return null;
  return (
    <View>
      <Heading text="Ready-made plans" />
      {rows.map(({ program, more }) => (
        <ReadyRow
          key={program.id}
          name={program.name}
          line={program.line}
          more={more}
          picture={<SmallShape steps={planShape(program)} />}
          onPress={() => p.onPlan(program.id)}
        />
      ))}
    </View>
  );
}

const openingOf = (you: You, log: Record_[]) => ({
  log: forRules(log),
  today: dayNumber(today()),
  me: you.me,
  opened: you.opened,
  plan: you.plan,
});
const needsOf = (program: Program) =>
  program.needs?.text ??
  sessionById(program.weeks[0]!.s[0]!).needs?.text ??
  "After six easy workouts";

export function ProgramPage(p: {
  id: string;
  onBack: () => void;
  /** On to the workout of the plan, where Start is. */
  onUsed: () => void;
}) {
  const { cardio } = useServices();
  const { colors } = useTheme();
  const { isTooSoon, wait } = useTaps();
  const plans = usePlanChange();
  const [plan, setPlan] = useState<PlanView | null | undefined>(undefined);
  const [open, setOpen] = useState(true);
  /** The plan that this one would take the place of. */
  const [goes, setGoes] = useState("");
  const program = programById(p.id);
  const load = useCallback(async () => {
    const [mine, you, log] = await Promise.all([cardio.plan(today()), cardio.you(), cardio.list()]);
    return {
      open: planOpen(p.id, openingOf(you, log)),
      plan: mine?.id === p.id ? mine : null,
      goes: mine && mine.id !== p.id && !mine.over ? mine.name : "",
    };
  }, [cardio, p.id]);
  const set = useCallback((found: { open: boolean; plan: PlanView | null; goes: string }) => {
    setOpen(found.open);
    setPlan(found.plan);
    setGoes(found.goes);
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
              <Note>
                {open
                  ? `${planFacts(program)}. The next workout is on Train.`
                  : `Not open yet. ${needsOf(program)}`}
              </Note>
              {open && goes !== "" && <Note>{`It takes the place of your plan ${goes}.`}</Note>}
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
        <Shape steps={planShape(program)} at={plan ? plan.week - (plan.over ? 0 : 1) : 0} />
        <Note>{program.line}</Note>
        <Heading text={`Week ${plan?.week ?? 1} of ${program.weeks.length}`} />
        <View>
          {rows.map((row, i) => {
            const session = sessionById(row.id);
            return (
              <View key={i} accessible style={[styles.row, { borderColor: colors.line }]}>
                <SmallShape steps={session.steps} />
                <Text style={[styles.name, { color: colors.ink }]}>{session.name}</Text>
                <Text style={[styles.min, { color: colors.ink2 }]}>
                  {row.done ? "Done" : `${Math.round(session.min)} min`}
                </Text>
              </View>
            );
          })}
        </View>
      </Page>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  name: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  min: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
