import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, render } from "@testing-library/react-native";
import type { ComponentType } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { LiftingStackParamList } from "../../src/navigation";
import { mockServices } from "../../src/services/mockServices";
import { type LiftingServices, ServicesContext } from "../../src/services/types";
import { BehindSheet, SheetHost } from "../../src/ui/Sheet";
import { ToastProvider } from "../../src/ui/Toast";

const Stack = createNativeStackNavigator<LiftingStackParamList>();

/**
 * Draws a screen in the order of App.tsx, without the store and the tabs. `others` are the screens
 * that it opens. What the tabs do needs a test with the whole App.
 */
export function drawScreen(
  Screen: ComponentType,
  others: Partial<Record<keyof LiftingStackParamList, ComponentType<any>>> = {},
  services: Partial<LiftingServices> = {},
) {
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider>
        <ToastProvider>
          <ServicesContext.Provider value={mockServices(services)}>
            <NavigationContainer>
              <SheetHost>
                <BehindSheet>
                  <Stack.Navigator screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="Tabs" component={Screen} />
                    {Object.entries(others).map(([name, component]) => (
                      <Stack.Screen
                        key={name}
                        name={name as keyof LiftingStackParamList}
                        component={component}
                      />
                    ))}
                  </Stack.Navigator>
                </BehindSheet>
              </SheetHost>
            </NavigationContainer>
          </ServicesContext.Provider>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

let waiting: Promise<void> | undefined;

/** Waits for what a press starts. */
export function moment(): Promise<void> {
  waiting = (async () => {
    await act(() => new Promise((done) => setTimeout(done, 50)));
  })();
  return waiting;
}

// A test that ran out of time can still be in an `act`, and nothing is drawn in the next test then.
afterEach(async () => {
  const last = waiting;
  waiting = undefined;
  if ("clock" in setTimeout) jest.runOnlyPendingTimers();
  await last?.catch(() => {});
});
