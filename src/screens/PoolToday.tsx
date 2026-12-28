/** Swimming and water polo in Something else today. */
import { useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import type { PoolRoutine } from "../core/routineTypes";
import { swum } from "../core/swimNow";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { LevelGate } from "./LevelGate";
import { needsBall, NoBall, PlanParts, PoolPlanList, usePoolPlans } from "./PoolPlans";

/** The one that is open at first. */
const FIRST = { swim: "p1", polo: "p5" };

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

/**
 * The list of a sport and the button under it. `sport` is `null` on the tab of lifting. `onDay` tells
 * that today’s swim has changed.
 */
export function usePoolToday(
  sport: PoolRoutine["sport"] | null,
  onStart: (routine: PoolRoutine) => void,
  onDay: () => void,
) {
  const { colors } = useTheme();
  const [chosen, setChosen] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const reread = () => setAgain((n) => n + 1);
  const plans = usePoolPlans(sport, again);
  if (!sport) return null;
  const openId = chosen ?? FIRST[sport];
  const open = plans?.find(({ ready }) => ready.id === openId);
  return {
    list: (
      <LevelGate onChoose={reread}>
        {plans && (
          <>
            <PoolPlanList
              sport={sport}
              plans={plans}
              icon={(plan) => (plan === open ? "chevron-up" : "chevron-down")}
              onPress={(plan) => setChosen(plan === open ? "" : plan.ready.id)}
              under={(plan) =>
                plan === open &&
                !plan.wait && (
                  <>
                    {needsBall(plan.routine) && (
                      <NoBall
                        changed={() => {
                          reread();
                          onDay();
                        }}
                      />
                    )}
                    <PlanParts plan={plan} />
                  </>
                )
              }
            />
            <Text style={[styles.note, { color: colors.ink2 }]}>Your plan stays as it is.</Text>
          </>
        )}
      </LevelGate>
    ),
    footer: open?.asked && (
      <Button
        kind="main"
        label={`Start ${open.ready.name}`}
        disabled={!!open.wait || !swum(open.rows).length}
        onPress={() => onStart(open.routine)}
      />
    ),
  };
}

const styles = StyleSheet.create({
  note: { fontFamily: FONT.medium, fontSize: SIZE.small, marginTop: 12 },
});
