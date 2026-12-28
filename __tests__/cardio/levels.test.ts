import { mockCardio } from "../../src/cardio/services/mock";

jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

test("a switch for the numbers changes the running workout at once", async () => {
  const cardio = mockCardio();
  await cardio.start({ machine: "bike" }, "2026-12-28");
  await cardio.change(1);
  await cardio.setLevels({ knob: false });
  const { running } = (await cardio.running())!;
  expect(running.me.knob).toBe(false);
  expect(running.baseMe?.knob ?? false).toBe(false);
});
