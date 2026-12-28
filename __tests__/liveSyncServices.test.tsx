import { render } from "@testing-library/react-native";
import { liveSync } from "../src/services/liveSync";
import { LiveServices } from "../src/services/LiveServices";
import { mockServices } from "../src/services/mockServices";
import { openStore } from "../src/services/store/openStore";
import { useServices } from "../src/services/types";
import type { LiftingServices } from "../src/services/types";
import { createRawTestDb } from "./helpers/testDb";

const made = {
  stop: jest.fn(),
  listen: jest.fn(),
  store: null as unknown,
  connection: { account: async () => null },
};
jest.mock("../src/services/liveSync", () => ({ liveSync: jest.fn() }));
jest.mock("../src/services/liveRoutines", () => ({
  ...jest.requireActual("../src/services/liveRoutines"),
  liveRoutines: jest.fn(() => ({})),
}));

test("LiveServices listens while it is shown, and gives the others the store that tells", async () => {
  const { liveRoutines } = jest.requireMock("../src/services/liveRoutines");
  const store = await openStore(createRawTestDb());
  // Not equal to the plain one, so the check below tells them apart
  made.store = { ...store, tells: true };
  made.listen.mockReturnValue(made.stop);
  jest.mocked(liveSync).mockReturnValue(made as never);
  let seen: LiftingServices | undefined;
  const Probe = () => {
    seen = useServices();
    return null;
  };
  const screen = render(
    <LiveServices store={store} openAgain={async () => {}}>
      <Probe />
    </LiveServices>,
  );
  // The same store, whose writes also go on to Health Connect
  expect(liveSync).toHaveBeenCalledWith(
    expect.objectContaining({ get: store.get, row: store.row }),
    expect.anything(),
  );
  expect(liveRoutines).toHaveBeenCalledWith(made.store);
  expect(seen!.sync).toBe(made);
  expect(seen!.connection).toBe(made.connection);
  expect(made.listen).toHaveBeenCalledTimes(1);
  expect(made.stop).not.toHaveBeenCalled();
  screen.unmount();
  expect(made.stop).toHaveBeenCalledTimes(1);
});

test("the mock services have a sync that is off", () => {
  expect(mockServices().sync.status()).toEqual({ state: "off", sent: 0, total: 0 });
});
