/** Swimming in Settings: your level and your steady pace. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { SwimLevel } from "../core/poolParts";
import { steadyPace } from "../core/swim";
import { addLog } from "../log";
import type { SwimSettings } from "../services/swimsTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { LEVEL_NAMES, LEVEL_QUESTION, LevelAnswers } from "../ui/LevelQuestion";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { SheetInput } from "../ui/SheetInput";
import { useToast } from "../ui/Toast";

type Open = "level" | "shorter" | "pace" | "pool" | null;
const POOLS = [25, 50];

const minutes = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** "3:40" in seconds, or `null`. */
function seconds(text: string): number | null {
  const [, m, s] = /^\s*(\d{1,2}):([0-5]\d)\s*$/.exec(text) ?? [];
  return m === undefined ? null : Number(m) * 60 + Number(s) || null;
}

export function SwimRows() {
  const { colors } = useTheme();
  const { swims } = useServices();
  const { show } = useToast();
  const [settings, setSettings] = useState<SwimSettings | null>(null);
  const [open, setOpen] = useState<Open>(null);

  useFocusEffect(
    useCallback(() => {
      swims
        .settings()
        .then(setSettings, (error: unknown) =>
          addLog(`[Lifting] Could not read the swim settings: ${error}`, "ERROR"),
        );
    }, [swims]),
  );

  if (!settings?.on) return null;
  const { level, pace, poolMeters } = settings;

  const save = async (work: () => Promise<Open>) => {
    try {
      const next = await work();
      setSettings(await swims.settings());
      setOpen(next);
    } catch (error) {
      addLog(`[Lifting] Could not save the swim settings: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    }
  };
  const chooseLevel = (next: SwimLevel) =>
    save(async () => {
      const shorter = level !== null && next < level && (await swims.hasPoolRoutines());
      await swims.set({ level: next });
      return shorter ? "shorter" : null;
    });
  const shorten = () =>
    save(async () => {
      if (level) await swims.shortenRoutines(level);
      return null;
    });
  const close = () => setOpen(null);

  return (
    <View>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Swimming
      </Text>
      <Row
        label="Your level"
        value={level ? LEVEL_NAMES[level] : "Not set"}
        onPress={() => setOpen("level")}
      />
      {level === 400 && (
        <Row
          label="Steady pace"
          value={pace ? `${minutes(pace)} per 100 m` : "Not tested"}
          onPress={() => setOpen("pace")}
        />
      )}
      <Row label="Pool length" value={`${poolMeters} m`} onPress={() => setOpen("pool")} />
      <Sheet title="Pool length" open={open === "pool"} onClose={close}>
        <View style={styles.sheet}>
          {POOLS.map((meters) => (
            <Button
              key={meters}
              kind={meters === poolMeters ? "main" : "soft"}
              label={`${meters} m`}
              onPress={() =>
                void save(async () => {
                  await swims.set({ poolMeters: meters });
                  return null;
                })
              }
            />
          ))}
        </View>
      </Sheet>
      <Sheet
        title={open === "shorter" ? "Make your pool routines shorter too?" : LEVEL_QUESTION}
        open={open === "level" || open === "shorter"}
        onClose={close}
      >
        {open === "shorter" ? (
          <View style={styles.sheet}>
            <Button kind="main" label="Make them shorter" onPress={() => void shorten()} />
            <Button kind="soft" label="Keep them" onPress={close} />
          </View>
        ) : (
          <LevelAnswers level={level} onChoose={(next) => void chooseLevel(next)} />
        )}
      </Sheet>
      <PaceTest
        open={open === "pace"}
        onClose={close}
        onPace={(next) =>
          void save(async () => {
            await swims.set({ pace: next });
            return null;
          })
        }
      />
    </View>
  );
}

function PaceTest(p: { open: boolean; onClose: () => void; onPace: (pace: number) => void }) {
  const { colors } = useTheme();
  const [short, setShort] = useState("");
  const [long, setLong] = useState("");
  const [problem, setProblem] = useState("");

  const use = () => {
    const t200 = seconds(short);
    const t400 = seconds(long);
    if (!t200 || !t400) return setProblem("Write each time like 3:40.");
    if (t400 <= 2 * t200)
      return setProblem("Your 400 m time has to be more than twice your 200 m time.");
    const pace = steadyPace(t200, t400);
    // Nobody holds 100 m under 50 s or over 5 minutes, so one of the times is a slip
    if (pace < 50 || pace > 300)
      return setProblem("These two times don’t fit together. Check them.");
    setProblem("");
    p.onPace(pace);
  };

  return (
    <Sheet
      title="Pace test"
      open={p.open}
      onClose={p.onClose}
      footer={<Button kind="main" label="Use this pace" onPress={use} />}
    >
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        Swim 200 m as fast as you can, rest well, then swim 400 m as fast as you can.
      </Text>
      <SheetInput label="200 m" placeholder="3:40" value={short} onChangeText={setShort} />
      <SheetInput label="400 m" placeholder="7:36" value={long} onChangeText={setLong} />
      {problem !== "" && <Text style={[styles.sub, { color: colors.redInk }]}>{problem}</Text>}
    </Sheet>
  );
}

function Row(p: { label: string; value: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Press
      label={`${p.label}, ${p.value}`}
      onPress={p.onPress}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <View style={styles.grow}>
        <Text style={[styles.text, { color: colors.ink }]}>{p.label}</Text>
        <Text style={[styles.sub, { color: colors.ink2 }]}>{p.value}</Text>
      </View>
      <Icon name="chevron-right" />
    </Press>
  );
}

const styles = StyleSheet.create({
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  grow: { flex: 1 },
  text: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  sub: { marginTop: 4, fontFamily: FONT.medium, fontSize: SIZE.small },
  sheet: { gap: 10 },
});
