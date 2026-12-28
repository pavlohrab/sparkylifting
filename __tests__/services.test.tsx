import { render, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { LiveServices } from "../src/services/LiveServices";
import { liveSettings } from "../src/services/liveSettings";
import { mockServices } from "../src/services/mockServices";
import { mockSettings } from "../src/services/mockSettings";
import { ServicesContext, useServices } from "../src/services/types";
import type { LiftingServices } from "../src/services/types";
import { openStore } from "../src/services/store/openStore";
import { createRawTestDb } from "./helpers/testDb";

test("useServices throws outside the provider", () => {
  const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(() => renderHook(useServices)).toThrow("Lifting services are missing");
  } finally {
    quiet.mockRestore();
  }
});

test("a component gets the service that the test gave", () => {
  const settings = mockSettings();
  const services = mockServices({ settings });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>
  );
  const { result } = renderHook(useServices, { wrapper });
  expect(result.current.settings).toBe(settings);
});

test.each([
  ["live", liveSettings],
  ["mock", () => mockSettings()],
])("the %s settings remember that the person has started", async (_, make) => {
  const settings = make(await openStore(createRawTestDb()));
  expect(await settings.started()).toBe(false);
  await settings.setStarted();
  expect(await settings.started()).toBe(true);
});

test("the mock settings can begin as started", async () => {
  expect(await mockSettings({ started: true }).started()).toBe(true);
});

test("LiveServices keeps the same services after a new render", async () => {
  const store = await openStore(createRawTestDb());
  const seen: LiftingServices[] = [];
  const openAgain = async () => {};
  // A new function each time, so that it always renders.
  const tree = () => {
    const Probe = () => {
      seen.push(useServices());
      return null;
    };
    return (
      <LiveServices store={store} openAgain={openAgain}>
        <Probe />
      </LiveServices>
    );
  };
  const { rerender } = render(tree());
  rerender(tree());
  expect(seen).toHaveLength(2);
  expect(seen[1]).toBe(seen[0]);
});
