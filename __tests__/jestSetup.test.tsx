import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { render, renderHook, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, { FadeIn, useSharedValue } from "react-native-reanimated";

const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const Train = () => (
  <>
    <Animated.View entering={FadeIn}>
      <Text>animated</Text>
    </Animated.View>
    <GestureDetector gesture={usePanGesture({})}>
      <Text>swiped</Text>
    </GestureDetector>
  </>
);
const Home = () => (
  <Tabs.Navigator>
    <Tabs.Screen name="Train" component={Train} />
  </Tabs.Navigator>
);

test("a screen can draw an animated view, a gesture, and a stack with tabs", () => {
  render(
    <GestureHandlerRootView>
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="Home" component={Home} />
        </Stack.Navigator>
      </NavigationContainer>
    </GestureHandlerRootView>,
  );
  expect(screen.getByText("animated")).toBeTruthy();
  expect(screen.getByText("swiped")).toBeTruthy();
});

test("a shared value keeps its value at the next render", () => {
  const { result, rerender } = renderHook(() => useSharedValue(1));
  const first = result.current;
  first.value = 2;
  rerender({});
  expect(result.current).toBe(first);
  expect(result.current.value).toBe(2);
});
