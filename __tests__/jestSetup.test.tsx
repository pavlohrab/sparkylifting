import BottomSheet, {
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { render, renderHook, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { FadeIn, useSharedValue } from "react-native-reanimated";

const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const Train = () => (
  <>
    <Animated.View entering={FadeIn}>
      <Text>animated</Text>
    </Animated.View>
    <BottomSheet>
      <BottomSheetView>
        <Text>sheet</Text>
      </BottomSheetView>
    </BottomSheet>
  </>
);
const Home = () => (
  <Tabs.Navigator>
    <Tabs.Screen name="Train" component={Train} />
  </Tabs.Navigator>
);

test("a screen can draw an animated view, a sheet, and a stack with tabs", () => {
  render(
    <GestureHandlerRootView>
      <BottomSheetModalProvider>
        <NavigationContainer>
          <Stack.Navigator>
            <Stack.Screen name="Home" component={Home} />
          </Stack.Navigator>
        </NavigationContainer>
        <BottomSheetModal>{null}</BottomSheetModal>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>,
  );
  expect(screen.getByText("animated")).toBeTruthy();
  expect(screen.getByText("sheet")).toBeTruthy();
});

test("a shared value keeps its value at the next render", () => {
  const { result, rerender } = renderHook(() => useSharedValue(1));
  const first = result.current;
  first.value = 2;
  rerender({});
  expect(result.current).toBe(first);
  expect(result.current.value).toBe(2);
});
