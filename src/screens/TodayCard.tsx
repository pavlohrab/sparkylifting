/**
 * The one suggestion on Train: a routine of the plan that fits today's body better comes first.
 * Each visit also brings the notification about missed muscles up to date.
 */
import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { betterToday, clashes } from "../core/better";
import { momentOf, partOf } from "../core/body";
import type { Routine } from "../core/routineTypes";
import { fromNext } from "../core/week";
import { addLog } from "../log";
import { type LiftingServices, useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { upNext } from "./upNext";
import { useRunning } from "./useRunning";

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

type Offer = { routine: Routine; line: string };

async function offerFor(services: LiftingServices, today: string): Promise<Offer | null> {
  const found = await upNext(services, today);
  // On a rest day of a plan with fixed days there is nothing to do first
  if (!found?.next?.isToday) return null;
  const { plan, saved, next } = found;
  const [swimmer, unreadable, lost, done] = await Promise.all([
    services.swims.swimmer(today),
    services.body.unreadable(),
    services.body.lostWorkouts(today),
    services.plan.done(today),
  ]);
  if (lost) return null;
  const isDone = (id: string) => done.some((w) => w.routineId === id && w.date === today);
  // A choice of one that is done today would do nothing
  const inOrder = fromNext(plan, next.routine.id)
    .filter((id) => !isDone(id))
    .flatMap((id) => saved.find((each) => each.id === id) ?? []);
  const routine = betterToday(next.routine, inOrder, swimmer, today, unreadable);
  if (!routine) return null;
  const parts = [...new Set(clashes(next.routine, swimmer, today).map(partOf))];
  const listed = [parts.slice(0, -1).join(", "), parts.at(-1)].filter(Boolean).join(" and ");
  const line = `${next.routine.name} works your ${listed}. ${routine.name} fits better today.`;
  return { routine, line };
}

/** `onTaken`: the card goes, and what is below it moves up. */
export function TodayCard({ onTaken }: { onTaken: () => void }) {
  const { colors } = useTheme();
  const services = useServices();
  const { plan: plans, routines, reminders } = services;
  const { show } = useToast();
  const focused = useIsFocused();
  const running = !!useRunning();
  const [offer, setOffer] = useState<Offer | null>(null);
  // The place of the offer stays empty until the next visit, so a second tap hits nothing
  const [isTaken, setTaken] = useState(false);
  const busy = useRef(false);
  const today = momentOf(new Date()).day;

  useEffect(() => {
    if (!focused) return;
    let last = 0;
    const update = () => {
      const now = ++last;
      reminders.due(today).catch((error: unknown) => failed("read what is due", error));
      offerFor(services, today).then(
        (next) => {
          if (now === last) setOffer(next);
        },
        (error: unknown) => {
          failed("look for a better routine", error);
          if (now === last) setOffer(null);
        },
      );
    };
    update();
    const stops = [routines.onChange(update), plans.onChange(update)];
    return () => {
      last = -1;
      stops.forEach((stop) => stop());
      setTaken(false);
    };
  }, [focused, services, routines, plans, reminders, today]);

  const take = async ({ routine }: Offer) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { undo } = await plans.chooseToday({ date: today, routineId: routine.id });
      onTaken();
      setTaken(true);
      show(`${routine.name} is first today.`, {
        undo: () => {
          setTaken(false);
          void undo().catch((error: unknown) => {
            failed("take the choice back", error);
            show("That couldn’t be undone. Try again.");
          });
        },
      });
    } catch (error) {
      failed("choose a routine for today", error);
      show("That couldn’t be saved. Try again.");
    } finally {
      busy.current = false;
    }
  };

  if (isTaken || !offer || running) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.soft }]}>
      <Text style={[styles.text, { color: colors.ink }]}>{offer.line}</Text>
      <Button
        kind="main"
        label={`Do ${offer.routine.name} first`}
        onPress={() => void take(offer)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 8, marginBottom: 20, borderRadius: SIZE.buttonRadius },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
