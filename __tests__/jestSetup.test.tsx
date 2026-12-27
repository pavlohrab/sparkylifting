import BottomSheet, {
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { FadeIn } from "react-native-reanimated";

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
