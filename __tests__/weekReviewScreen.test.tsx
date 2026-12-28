import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { byId } from "../src/catalog/types";
import { change } from "../src/core/reviewOffer";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Train } from "../src/screens/Train";
import { WeekReviewRow } from "../src/screens/WeekReview";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockReview } from "../src/services/mockReview";
import { mockWorkout } from "../src/services/mockWorkout";
import type { ReviewItem, ReviewServices, WeekReview } from "../src/services/reviewTypes";
import type { RoutineServices } from "../src/services/routinesTypes";
import { mockStore } from "../src/services/store/mockStore";
import { Press } from "../src/ui/Press";
import { drawScreen } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const TODAY = "2026-12-28";
const ROW = "barbell-bent-over-row";

const lift = (id: string, sets = 3) => ({
  ...routineExercise(byId(id)!),
  sets,
  restSeconds: 120,
});
const routine = (id: string, name: string, ...ids: string[]): Routine => ({
  ...{ id, name, folder: null, sport: "lift" },
  exercises: ids.map((each) => lift(each)),
});
const PULL = routine("pull", "Pull", ROW);
const HOME = routine("home", "No equipment", "push-up");

const sets = [10, 9, 8].map((reps) => ({
  ...{ kg: 50, reps, seconds: null, meters: null, warmup: false, setType: null },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
}));
const still: ReviewItem = {
  ...{ kind: "still", key: ROW, routineId: "pull", best: sets, hard: false },
  ...{ name: "Barbell Bent-Over Row", routineName: "Pull", now: lift(ROW) },
  offer: { kind: "sets", sets: 4 },
};
const easy: ReviewItem = {
  ...{ kind: "easy", key: "push-up", routineId: "home", reps: 20 },
  ...{ name: "Push-Up", routineName: "No equipment", now: lift("push-up") },
  offer: { kind: "harder", to: "decline-push-up" },
};
const changes = (...items: ReviewItem[]): WeekReview => ({ kind: "changes", items });
const lighter: WeekReview = {
  ...{ kind: "lighter", routineId: "pull", name: "Pull", sets: 8, of: 12 },
  down: {
    workouts: 2,
    lifts: [ROW, "lat-pulldown", "dumbbell-curl"].map((key) => ({
      key,
      before: sets,
      after: sets,
    })),
  },
};

let routines: RoutineServices;
beforeEach(async () => {
  routines = liveRoutines(mockStore());
  await routines.save(PULL);
  await routines.save(HOME);
});

/** A mock that changes the routine on a tap, as the live one does. */
function reviewOf(shown: WeekReview | null): ReviewServices {
  const mock = mockReview(shown);
  return {
    ...mock,
    take: async (item) => {
      const before = (await routines.list()).find(({ id }) => id === item.routineId)!;
      await routines.save(change(before, item.key, item.offer).routine);
      const { undo } = await mock.take(item);
      return {
        undo: async () => {
          await routines.save(before);
          await undo();
        },
      };
    },
  };
}

/** Longer than the row waits before it asks. */
const moment = () => act(() => new Promise((done) => setTimeout(done, 400)));
const Row = () => <WeekReviewRow today={TODAY} />;
async function draw(review: ReviewServices, more: Parameters<typeof drawScreen>[2] = {}) {
  drawScreen(Row, {}, { review, routines, ...more });
  await moment();
}
const tap = async (text: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name: text }));
  await moment();
};
const rowButton = () => screen.queryByRole("button", { name: /^Weekly review/ });
/** Waits for the sheet to be gone too, because what is behind it is not found. */
async function done() {
  await tap("Done");
  await moment();
  await moment();
}
const pull = async () => (await routines.list()).find(({ id }) => id === "pull")!;

test("without a review there is no row", async () => {
  await draw(reviewOf(null));
  expect(screen.queryByText("Weekly review")).toBeNull();
});

test("the row is not there while a workout runs", async () => {
  const workout = mockWorkout();
  await workout.start(PULL, TODAY, []);
  await draw(reviewOf(changes(still)), { workout });
  expect(screen.queryByText("Weekly review")).toBeNull();
});

test("one change: the row, the reason, the tap, its Undo and Done", async () => {
  await draw(reviewOf(changes(still)));
  expect(screen.getByText("Barbell Bent-Over Row isn’t going up.")).toBeTruthy();
  await tap(/^Weekly review/);
  expect(
    screen.getByText("Your last 3 workouts didn’t go past 50 kg × 10, 9, 8. You do 3 sets."),
  ).toBeTruthy();
  expect(await pull()).toEqual(PULL);

  await tap("Do 4 sets, Barbell Bent-Over Row");
  expect(screen.getByText("You do 4 sets in Pull now.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Undo for Barbell Bent-Over Row" })).toBeTruthy();

  await tap("Close");
  expect(screen.getByText("1 change made")).toBeTruthy();
  await tap(/^Weekly review/);
  await tap("Undo for Barbell Bent-Over Row");
  expect(await pull()).toEqual(PULL);
  await tap("Do 4 sets, Barbell Bent-Over Row");

  await done();
  expect(rowButton()).toBeNull();
  expect(await pull()).toMatchObject({ exercises: [{ sets: 4 }] });
});

test("Done without a tap changes no routine", async () => {
  await draw(reviewOf(changes(still)));
  await tap(/^Weekly review/);
  await done();
  expect(rowButton()).toBeNull();
  expect(await pull()).toEqual(PULL);
});

test("one set of push-ups moves to the harder step", async () => {
  await draw(reviewOf(changes(easy)));
  expect(screen.getByText("Push-Up is easy for you now.")).toBeTruthy();
  await tap(/^Weekly review/);
  expect(
    screen.getByText("You reached 20 reps on every set in your last 2 workouts."),
  ).toBeTruthy();
  await tap("Do 1 set of Decline Push-Up, Push-Up");
  expect(
    screen.getByText("You do 1 set of Decline Push-Up and 2 sets of Push-Up in No equipment now."),
  ).toBeTruthy();
});

test("a change that no longer fits says so and goes", async () => {
  const review = reviewOf(changes(still, easy));
  review.take = async () => {
    throw new Error("This change no longer fits");
  };
  await draw(review);
  expect(screen.getByText("You can change 2 exercises.")).toBeTruthy();
  await tap(/^Weekly review/);
  await tap("Do 4 sets, Barbell Bent-Over Row");
  expect(screen.getByText("This change no longer fits.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Do 4 sets/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Do 1 set of Decline Push-Up, Push-Up" })).toBeTruthy();
});

test("a lighter workout: made, named on the row, and gone after it", async () => {
  const review = reviewOf(lighter);
  const close = jest.spyOn(review, "close");
  await draw(review);
  expect(screen.getByText("3 exercises went down.")).toBeTruthy();
  await tap(/^Weekly review/);
  expect(screen.getByText("Pull can have 8 sets in place of 12, only next time.")).toBeTruthy();
  expect(screen.queryByText(/Push/)).toBeNull();

  await tap("Make Pull lighter");
  expect(screen.getByText("Pull has 8 sets next time.")).toBeTruthy();

  await done();
  expect(close).toHaveBeenCalledWith(["lighter"], TODAY);
  expect(screen.getByText("Pull is lighter")).toBeTruthy();
  expect(screen.getByText("It has 8 sets next time.")).toBeTruthy();
  await tap(/^Pull is lighter/);
  expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
});

test("the row of a lighter workout is gone after it", async () => {
  const review = reviewOf(lighter);
  let isDone = false;
  const waiting = review.lighter;
  review.lighter = async () => (isDone ? null : waiting());
  await draw(review);
  await tap(/^Weekly review/);
  await tap("Make Pull lighter");
  await tap("Close");

  isDone = true;
  // Anything that makes Train read again
  await act(() => routines.save(HOME));
  await moment();
  expect(screen.queryByText("Pull is lighter")).toBeNull();
  expect(screen.queryByText("Weekly review")).toBeNull();
});

test("a lighter workout that waits from before the app start can be taken back", async () => {
  const review = reviewOf(null);
  let waiting: Awaited<ReturnType<ReviewServices["lighter"]>> = {
    ...{ routineId: "pull", name: "Pull", sets: 8, of: 12 },
  };
  review.lighter = async () => waiting;
  review.dropLighter = async () => void (waiting = null);
  await draw(review);
  await tap(/^Pull is lighter/);
  await tap("Undo");
  expect(waiting).toBeNull();
  expect(screen.queryByText("Pull is lighter")).toBeNull();
});

test("Train draws its routines before it asks for the review", async () => {
  const review = reviewOf(changes(still));
  const read = jest.spyOn(review, "read").mockReturnValue(new Promise(() => {}));
  drawScreen(Train, {}, { review, routines });
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(screen.getByText("Routines")).toBeTruthy();
  expect(read).not.toHaveBeenCalled();
  await moment();
  expect(read).toHaveBeenCalled();
});

test("a read that began before a tap takes no Undo away", async () => {
  const review = reviewOf(changes(still));
  const { read, take } = review;
  let answerOld = () => {};
  let finishTap = () => {};
  await draw(review);
  await tap(/^Weekly review/);
  // This read began before the tap and says at the end that nothing is left
  review.read = () => new Promise((done) => (answerOld = () => done(null)));
  await act(() => routines.save(HOME));
  await moment();
  review.read = read;
  review.take = async (item) => {
    const done = await take(item);
    await new Promise<void>((resolve) => (finishTap = resolve));
    return done;
  };
  await tap(/^Do 4 sets/);
  await act(async () => answerOld());
  await act(async () => finishTap());
  await moment();
  expect(screen.getByRole("button", { name: "Undo for Barbell Bent-Over Row" })).toBeTruthy();
});

test("behind another screen Train asks nothing, and asks when it is back", async () => {
  const review = reviewOf(changes(still));
  const read = jest.spyOn(review, "read");
  const Under = () => {
    const { navigate } = useNavigation<{ navigate(name: string): void }>();
    return (
      <>
        <Press label="Away" onPress={() => navigate("License")} style={{}}>
          {null}
        </Press>
        <WeekReviewRow today={TODAY} />
      </>
    );
  };
  const Over = () => {
    const { goBack } = useNavigation();
    return (
      <Press label="Return" onPress={goBack} style={{}}>
        {null}
      </Press>
    );
  };
  drawScreen(Under, { License: Over }, { review, routines });
  await moment();
  await tap("Away");
  read.mockClear();
  await act(() => routines.save(HOME));
  await moment();
  expect(read).not.toHaveBeenCalled();
  await tap("Return");
  expect(read).toHaveBeenCalled();
});

test("a workout that is thrown away: the review is read again", async () => {
  const workout = mockWorkout();
  await workout.start(PULL, TODAY, []);
  const review = reviewOf(changes(still));
  const read = jest.spyOn(review, "read");
  await draw(review, { workout });
  expect(read).not.toHaveBeenCalled();
  await act(async () => void (await workout.discard()));
  await moment();
  expect(screen.getByText("Barbell Bent-Over Row isn’t going up.")).toBeTruthy();
});

test("Done in a new week closes this week when nothing was tapped last week", async () => {
  const review = reviewOf(changes(still));
  const close = jest.spyOn(review, "close");
  const before = drawScreen(() => <WeekReviewRow today="2026-12-21" />, {}, { review, routines });
  await moment();
  before.unmount();
  await draw(review);
  await tap(/^Weekly review/);
  await done();
  expect(close).toHaveBeenCalledWith([ROW], TODAY);
});

test("without a weight, the sets say what they count", async () => {
  const bare = (reps: number | null, seconds: number | null) =>
    sets.map((set) => ({ ...set, kg: 0, reps, seconds }));
  const hold: ReviewItem = {
    ...{ ...easy, kind: "still", hard: false, best: bare(null, 40) },
    ...{ now: { ...easy.now, timed: true }, offer: { kind: "sets", sets: 4 } },
  };
  await draw(reviewOf(changes(hold)));
  await tap(/^Weekly review/);
  expect(
    screen.getByText("Your last 3 workouts didn’t go past 40, 40, 40 seconds. You do 3 sets."),
  ).toBeTruthy();
});

test("a lighter workout: the sets without a weight say reps", async () => {
  if (lighter.kind !== "lighter") throw new Error("not lighter");
  const bare = sets.map((set) => ({ ...set, kg: 0 }));
  const lifts = [{ key: ROW, before: bare, after: bare }];
  await draw(reviewOf({ ...lighter, down: { workouts: 2, lifts } }));
  await tap(/^Weekly review/);
  expect(screen.getByText("10, 9, 8 reps, then 10, 9, 8 reps")).toBeTruthy();
});
