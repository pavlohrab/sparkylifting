/** The injuries, each with its side, and the form for a new one. */
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type Injury, type InjuryArea, momentOf, type Side } from "../core/body";
import { lastOver } from "../core/bodyState";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { capital, injuryName } from "./words";

const PLACES: [string, InjuryArea][] = [
  ["Shoulder", "shoulder"],
  ["Elbow or hand", "arm"],
  ["Back", "back"],
  ["Hip or groin", "hip"],
  ["Knee", "knee"],
  ["Ankle or foot", "ankle"],
];
const SIDED: InjuryArea[] = ["shoulder", "arm", "hip", "knee", "ankle"];
const NEEDS_SIDE: InjuryArea[] = ["shoulder", "arm"];
const SIDES: Side[] = ["left", "right"];
/** A healed injury leaves, and the next one moves under the finger. */
const DOUBLE_TAP_MS = 600;

type Draft = { area: InjuryArea | null; side: Side | null };
const EMPTY: Draft = { area: null, side: null };

type Props = {
  open: boolean;
  onClose: () => void;
  injuries: Injury[];
  /** Saves in its turn, says when that failed and reads the body again. */
  save: (work: () => Promise<void>) => Promise<void>;
};

export function InjurySheet({ open, onClose, injuries, save }: Props) {
  const { colors } = useTheme();
  const { body } = useServices();
  const { show } = useToast();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  const healedAt = useRef(0);
  const form = adding || injuries.length === 0;
  const { area, side } = draft;
  const ready = area !== null && (side !== null || !NEEDS_SIDE.includes(area));

  const reset = () => {
    setAdding(false);
    setDraft(EMPTY);
  };
  const close = () => {
    reset();
    onClose();
  };
  const add = () =>
    save(async () => {
      if (!area) return;
      // One without a side gets it, so that one injury doesn't stand there twice
      const unsided = injuries.find((one) => one.area === area && one.side === null);
      // Onto a side that is injured already, the two would become one
      const taken = injuries.some((one) => one.area === area && one.side === side);
      if (side && unsided && !taken) await body.updateInjury(unsided.id, { side });
      else await body.addInjury({ area, side, cleared: null, from: momentOf(new Date()) });
      reset();
    });
  const heal = (injury: Injury) =>
    save(async () => {
      const now = momentOf(new Date());
      // A second tap would take the place of the Undo of the first one
      if (!(await body.read(now.day)).injuries.some(({ id }) => id === injury.id)) return;
      const done = await body.healed(injury.area, injury.side, now);
      healedAt.current = Date.now();
      const next = await body.read(now.day);
      // One that was added by mistake leaves no first time back
      const real = lastOver(next, null, ({ id }) => id === injury.id);
      show(real ? "Good. The first time back is lighter." : "Injury removed.", {
        undo: () => void save(() => done.undo()),
      });
      if (next.injuries.length === 0) close();
    });

  const has = (of: InjuryArea) => injuries.some((one) => one.area === of) || (form && area === of);
  const heading = [styles.heading, { color: colors.ink }];
  return (
    <Sheet
      title={injuries.length > 1 ? "Injuries" : "Injury"}
      open={open}
      onClose={close}
      footer={
        form ? (
          <>
            <Button
              kind="main"
              label={!area ? "Choose what is injured" : ready ? "Add this injury" : "Choose a side"}
              disabled={!ready}
              onPress={() => void add()}
            />
            {injuries.length > 0 && <Button kind="soft" label="Back" onPress={reset} />}
          </>
        ) : (
          <Button kind="main" label="Done" onPress={close} />
        )
      }
    >
      {injuries.map((injury) => (
        <View key={injury.id} style={styles.injury}>
          <View style={styles.row}>
            <Text style={[...heading, styles.grow]}>{capital(injuryName(injury))}</Text>
            <Press
              label={`Your ${injuryName(injury)} is healed`}
              onPress={() => {
                if (Date.now() - healedAt.current >= DOUBLE_TAP_MS) void heal(injury);
              }}
              style={{ ...styles.button, backgroundColor: colors.soft }}
            >
              <Text style={[styles.text, { color: colors.ink }]}>It is healed</Text>
            </Press>
          </View>
          {SIDED.includes(injury.area) && (
            <View style={styles.row}>
              {SIDES.map((each) => {
                const on = injury.side === each;
                // Two of one side would become one, and one of them would be gone
                const taken =
                  !on && injuries.some((one) => one.area === injury.area && one.side === each);
                return (
                  <Press
                    key={each}
                    label={capital(injuryName({ area: injury.area, side: each }))}
                    state={{ selected: on }}
                    disabled={taken}
                    onPress={() => void save(() => body.updateInjury(injury.id, { side: each }))}
                    style={{
                      ...styles.button,
                      ...styles.grow,
                      backgroundColor: on ? colors.sel : colors.soft,
                      opacity: taken ? 0.45 : 1,
                    }}
                  >
                    <Text style={[styles.text, { color: on ? colors.onSel : colors.ink }]}>
                      {capital(each)}
                    </Text>
                  </Press>
                );
              })}
            </View>
          )}
        </View>
      ))}
      {form ? (
        <>
          <Text accessibilityRole="header" style={heading}>
            What is injured?
          </Text>
          <View style={styles.chips}>
            {PLACES.map(([name, each]) => (
              <Chip
                key={each}
                label={name}
                on={area === each}
                onPress={() => setDraft({ area: each, side: null })}
              />
            ))}
          </View>
          {area && SIDED.includes(area) && (
            <>
              <Text accessibilityRole="header" style={heading}>
                Which side?
              </Text>
              <View style={styles.chips}>
                {SIDES.map((each) => (
                  <Chip
                    key={each}
                    label={capital(each)}
                    on={side === each}
                    onPress={() => setDraft({ area, side: side === each ? null : each })}
                  />
                ))}
              </View>
            </>
          )}
        </>
      ) : (
        <Button
          kind="soft"
          icon="plus"
          label="Add another injury"
          onPress={() => setAdding(true)}
        />
      )}
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        We leave out exercises that train it directly
        {has("shoulder") ? ", and pressing over your head" : ""}
        {has("back") ? ", and deadlifts and swings" : ""}. This is a simple rule and not a
        treatment. Ask a doctor or physiotherapist what you can do.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  injury: { gap: 8, marginBottom: 16 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  grow: { flexGrow: 1 },
  heading: { marginTop: 8, marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h3 },
  button: {
    minHeight: SIZE.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: SIZE.buttonRadius,
  },
  text: { fontFamily: FONT.bold, fontSize: SIZE.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  sub: { marginTop: 16, fontFamily: FONT.medium, fontSize: SIZE.small },
});
