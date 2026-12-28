import type { Sport } from "../src/core/poolTypes";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { overlapFraction, toHealthRecords } from "../src/services/healthRecords";

const AMSTERDAM = "Europe/Amsterdam";
/** A time on the day of the workout, which is in winter. */
const at = (time: string) => `2027-01-12T${time}.000Z`;

const set = (over: Partial<DoneSet> = {}): DoneSet => ({
  kg: 60,
  reps: 10,
  seconds: null,
  warmup: false,
  meters: null,
  setType: null,
  restSeconds: null,
  rir: null,
  rpe: null,
  startedAt: null,
  completedAt: null,
  ...over,
});

const timed = (from: string, to: string, over: Partial<DoneSet> = {}) =>
  set({ startedAt: at(from), completedAt: at(to), ...over });

const exercise = (
  name: string,
  sets: DoneSet[],
  key = name.toLowerCase().replaceAll(" ", "-"),
): DoneExercise => ({
  entryId: key,
  key,
  name,
  supersetGroup: null,
  pain: null,
  state: null,
  program: false,
  planned: sets.length,
  asked: null,
  full: null,
  sets,
});

const workout = (
  exercises: DoneExercise[],
  sport: Sport = "lift",
  over: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  id: "w1",
  date: "2027-01-12",
  startedAt: at("17:00:00"),
  finishedAt: at("18:00:00"),
  name: "Push day",
  sport,
  routineId: null,
  feel: null,
  pain: false,
  exercises,
  ...over,
});

const records = (w: WorkoutRecord) => toHealthRecords(w, 3, AMSTERDAM);
const session = (w: WorkoutRecord) => {
  const { session } = records(w);
  if (session.recordType !== "ExerciseSession") throw new Error(session.recordType);
  return session;
};
const times = (w: WorkoutRecord) =>
  session(w).segments!.map(({ startTime, endTime }) => [startTime, endTime]);

test("a lift with 3 sets gives type 70 and three segments with their reps", () => {
  const w = workout([
    exercise("Barbell Bench Press", [
      timed("17:01:00", "17:02:00"),
      timed("17:05:00", "17:06:00"),
      timed("17:09:00", "17:10:00", { reps: 8 }),
    ]),
  ]);
  const s = session(w);
  expect(s).toMatchObject({
    exerciseType: 70,
    title: "Push day",
    startTime: at("17:00:00"),
    endTime: at("18:00:00"),
  });
  // 65 is the segment for lifting in general.
  expect(s.segments).toEqual([
    { startTime: at("17:01:00"), endTime: at("17:02:00"), segmentType: 65, repetitions: 10 },
    { startTime: at("17:05:00"), endTime: at("17:06:00"), segmentType: 65, repetitions: 10 },
    { startTime: at("17:09:00"), endTime: at("17:10:00"), segmentType: 65, repetitions: 8 },
  ]);
  expect(records(w).distance).toBeNull();
});

test("segments are in the order of time, never overlap and never reach outside the workout", () => {
  const w = workout([
    exercise("Squat", [timed("17:02:00", "17:04:00"), timed("17:59:00", "18:05:00")]),
    exercise("Row", [
      timed("17:03:00", "17:05:00"),
      // Inside the first one, so nothing of it is left.
      timed("17:02:30", "17:03:30"),
      timed("16:59:00", "17:01:00"),
    ]),
  ]);
  expect(times(w)).toEqual([
    [at("17:00:00"), at("17:01:00")],
    [at("17:02:00"), at("17:04:00")],
    [at("17:04:00"), at("17:05:00")],
    [at("17:59:00"), at("18:00:00")],
  ]);
});

test("a set without both times gives no segment", () => {
  const w = workout([
    exercise("Squat", [
      set(),
      set({ startedAt: at("17:01:00") }),
      set({ completedAt: at("17:02:00") }),
      timed("17:03:00", "17:04:00"),
    ]),
  ]);
  expect(times(w)).toEqual([[at("17:03:00"), at("17:04:00")]]);
});

test("a time that can't be read gives no segment and doesn't stop the workout", () => {
  const w = workout([
    exercise("Squat", [
      set({ startedAt: "", completedAt: "soon" }),
      set({ startedAt: at("17:01:00"), completedAt: "soon" }),
      set({ startedAt: "soon", completedAt: at("17:02:00") }),
      timed("17:03:00", "17:04:00"),
    ]),
  ]);
  expect(times(w)).toEqual([[at("17:03:00"), at("17:04:00")]]);
});

test("the notes list the sets", () => {
  const w = workout([
    exercise("Barbell Bench Press", [set({ kg: 40, warmup: true }), set(), set(), set()]),
    exercise(
      "Plank",
      [1, 2, 3].map(() => set({ kg: 0, reps: null, seconds: 45 })),
    ),
    exercise(
      "Push-Up",
      [1, 2, 3].map(() => set({ kg: 0, reps: 12 })),
    ),
    exercise("Assisted Pull-Up", [set({ kg: 30, reps: 8 })], "assisted-pull-up"),
    exercise("Squat", [
      set({ kg: 80, reps: 5 }),
      set({ kg: 80, reps: 5 }),
      set({ kg: 82.5, reps: 5 }),
    ]),
    // It hurt before the first set.
    exercise("Curl", []),
  ]);
  expect(session(w).notes).toBe(
    [
      "Barbell Bench Press 3×10 @ 60 kg",
      "Plank 3×45 s",
      "Push-Up 3×12",
      "Assisted Pull-Up 1×8 @ 30 kg of help",
      "Squat 2×5 @ 80 kg, 1×5 @ 82.5 kg",
    ].join("\n"),
  );
});

test("a swim of 600 m has type 74 and 600 m", () => {
  const w = workout(
    [
      exercise("Freestyle", [
        timed("17:01:00", "17:11:00", { kg: 0, reps: null, meters: 400 }),
        set({ kg: 0, reps: null, meters: 200 }),
      ]),
    ],
    "swim",
  );
  expect(session(w)).toMatchObject({ exerciseType: 74, notes: "Freestyle 1×400 m, 1×200 m" });
  // 62 is a swim in a pool.
  expect(session(w).segments!.map((s) => s.segmentType)).toEqual([62]);
  expect(records(w).distance).toMatchObject({
    recordType: "Distance",
    startTime: at("17:00:00"),
    endTime: at("18:00:00"),
    startZoneOffset: { totalSeconds: 3600 },
    endZoneOffset: { totalSeconds: 3600 },
    distance: { value: 600, unit: "meters" },
  });
});

test("water polo has type 80", () => {
  const w = workout([exercise("Passes", [timed("17:01:00", "17:02:00", { kg: 0 })])], "polo");
  expect(session(w).exerciseType).toBe(80);
  // Health Connect takes no segment for lifting here, so it is one of the kind "other workout".
  expect(session(w).segments!.map((s) => s.segmentType)).toEqual([38]);
});

test("every id starts with sparky-exercise- and the id of the workout", () => {
  const w = workout([exercise("Freestyle", [set({ meters: 100 })])], "swim", { id: "abc" });
  const { session, distance } = records(w);
  expect([session.metadata, distance?.metadata]).toEqual([
    { clientRecordId: "sparky-exercise-abc-session-3", clientRecordVersion: 3, recordingMethod: 3 },
    {
      clientRecordId: "sparky-exercise-abc-distance-3",
      clientRecordVersion: 3,
      recordingMethod: 3,
    },
  ]);
});

test("in winter in Amsterdam the offset is 3,600 seconds", () => {
  expect(session(workout([]))).toMatchObject({
    startZoneOffset: { totalSeconds: 3600 },
    endZoneOffset: { totalSeconds: 3600 },
  });
});

test.each([
  ["midnight", "2027-01-12T22:30:00.000Z", "2027-01-12T23:30:00.000Z", 3600, 3600],
  ["the change to summer time", "2027-03-28T00:30:00.000Z", "2027-03-28T01:30:00.000Z", 3600, 7200],
  ["the change to winter time", "2027-10-31T00:30:00.000Z", "2027-10-31T01:30:00.000Z", 7200, 3600],
])("a workout over %s has the offsets of its start and end", (_, startedAt, finishedAt, a, b) => {
  expect(session(workout([], "lift", { startedAt, finishedAt }))).toMatchObject({
    startTime: startedAt,
    endTime: finishedAt,
    startZoneOffset: { totalSeconds: a },
    endZoneOffset: { totalSeconds: b },
  });
});

test.each(["17:00:00", "16:00:00"])(
  "an end at %s gives an end one minute after the start",
  (end) => {
    const w = workout([], "lift", { finishedAt: at(end) });
    expect(session(w).endTime).toBe(at("17:01:00"));
  },
);

test.each([
  ["17:00:00", "18:00:00", 1],
  ["17:30:00", "19:00:00", 0.5],
  ["18:00:00", "19:00:00", 0],
])("a workout from %s to %s covers %d of ours", (from, to, part) => {
  const span = (a: string, b: string) => ({ start: new Date(at(a)), end: new Date(at(b)) });
  expect(overlapFraction(span("17:00:00", "18:00:00"), span(from, to))).toBe(part);
});

test("an empty time is covered by nothing", () => {
  const empty = { start: new Date(at("17:00:00")), end: new Date(at("17:00:00")) };
  expect(overlapFraction(empty, empty)).toBe(0);
});
