/** The pool in the ready-made routines. */
import { Fragment, useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import type { PoolRoutine } from "../core/routineTypes";
import { swum } from "../core/swimNow";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { LevelGate } from "./LevelGate";
import { Group, needsBall, NoBall, PlanParts, PoolPlanList, usePoolPlans } from "./PoolPlans";
import { SPORT_NAME } from "./poolWords";

/** The one that is open at first. */
const FIRST = "p1";

/** Whether swimming is on, read each time the sheet opens. */
export function useSwimming(open: boolean): boolean {
  const { swims } = useServices();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!open) return;
    swims.settings().then(
      (settings) => setOn(settings.on),
      (error: unknown) => addLog(`[Lifting] Could not read the swim settings: ${error}`, "ERROR"),
    );
  }, [swims, open]);
  return open && on;
}

/** In place of the list until it is read, so the page is never empty. */
function Loading() {
  const { colors } = useTheme();
  return <Text style={[styles.loading, { color: colors.ink2 }]}>Loading the routines…</Text>;
}

/**
 * The list of the pool and the buttons under it, `null` while another tab is open.
 */
export function usePoolToday(
  isOpen: boolean,
  onStart: (routine: PoolRoutine) => void,
  onSave: (routine: PoolRoutine) => void,
) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const reread = () => setAgain((n) => n + 1);
  const swim = usePoolPlans(isOpen ? "swim" : null, again);
  const polo = usePoolPlans(isOpen ? "polo" : null, again);
  if (!isOpen) return null;
  const openId = chosen ?? FIRST;
  const open = [...(swim ?? []), ...(polo ?? [])].find(({ ready }) => ready.id === openId);
  const loading = <Loading />;
  return {
    list: (
      <LevelGate onChoose={reread} loading={loading}>
        {!swim && !polo && loading}
        {(["swim", "polo"] as const).map((sport) => {
          const plans = sport === "swim" ? swim : polo;
          return (
            plans && (
              <Fragment key={sport}>
                <Group name={SPORT_NAME[sport]} />
                <PoolPlanList
                  sport={sport}
                  plans={plans}
                  icon={(plan) => (plan === open ? "chevron-up" : "chevron-down")}
                  onPress={(plan) => setChosen(plan === open ? "" : plan.ready.id)}
                  under={(plan) =>
                    plan === open &&
                    !plan.wait && (
                      <>
                        {needsBall(plan.routine) && <NoBall changed={reread} />}
                        <PlanParts plan={plan} />
                      </>
                    )
                  }
                />
              </Fragment>
            )
          );
        })}
      </LevelGate>
    ),
    footer: open?.asked && (
      <>
        <Button kind="soft" label="Save as routine" onPress={() => onSave(open.routine)} />
        <Button
          kind="main"
          label="Start"
          disabled={!!open.wait || !swum(open.rows).length}
          onPress={() => onStart(open.routine)}
        />
      </>
    ),
  };
}

const styles = StyleSheet.create({
  loading: { marginTop: 16, fontFamily: FONT.medium, fontSize: SIZE.text },
});
