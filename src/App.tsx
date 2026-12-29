import { BottomTabBar, createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
  DefaultTheme,
  getActionFromState,
  NavigationContainer,
  useIsFocused,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as NavigationBar from "expo-navigation-bar";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { startTransition, useEffect, useState } from "react";
import {
  Appearance,
  Linking,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { addLog } from "./log";
import { type LiftingStackParamList, type LiftingTabParamList, LINKING } from "./navigation";
import { Builder } from "./screens/Builder";
import { Cardio } from "./cardio/screens/Cardio";
import { CardioRun } from "./cardio/screens/CardioRun";
import { ChooseExercise } from "./screens/ChooseExercise";
import { Connect } from "./screens/Connect";
import { Exercise } from "./screens/Exercise";
import { Exercises } from "./screens/Exercises";
import { Finish } from "./screens/Finish";
import { ImportHevy } from "./screens/ImportHevy";
import { ImportPlan } from "./screens/ImportPlan";
import { License } from "./screens/License";
import { Plans } from "./screens/Plans";
import { CardioRoutine } from "./screens/CardioRoutine";
import { PoolRoutine } from "./screens/PoolRoutine";
import { Progress } from "./screens/Progress";
import { Ready } from "./screens/Ready";
import { Saved } from "./screens/Saved";
import { Settings } from "./screens/Settings";
import { PLUS_TOP } from "./screens/StartPlus";
import { Swim } from "./screens/Swim";
import { Train } from "./screens/Train";
import { Welcome } from "./screens/Welcome";
import { Workout } from "./screens/Workout";
import { WorkoutBar } from "./screens/WorkoutBar";
import { YourBody } from "./screens/YourBody";
import { liveConnection } from "./services/liveConnection";
import { liveSettings } from "./services/liveSettings";
import { LiveServices } from "./services/LiveServices";
import { openFile } from "./services/store/openFile";
import type { LocalStore } from "./services/store/storeTypes";
import { useServices } from "./services/types";
import { StoreGate, StoreProblem } from "./StoreGate";
import { FONT, useTheme } from "./theme";
import { Icon } from "./ui/Icon";
import { BehindSheet, SheetHost } from "./ui/Sheet";
import { ToastProvider, useToastAbove } from "./ui/Toast";

const Stack = createNativeStackNavigator<LiftingStackParamList>();
const Tab = createBottomTabNavigator<LiftingTabParamList>();

void SplashScreen.preventAutoHideAsync();

// While the app is open, the end of a rest only makes its sound
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const addressOf = (response: Notifications.NotificationResponse | null) => {
  const url = response?.notification.request.content.data?.url;
  return typeof url === "string" ? url : null;
};

/** A tap on a notification opens its address, also when it started the app. */
const linking: typeof LINKING = {
  ...LINKING,
  // A workout under another screen comes back, so a second one never lies on top
  getActionFromState: (state, options) => {
    const action = getActionFromState(state, options);
    if (action?.type !== "NAVIGATE") return action;
    return { ...action, payload: { ...action.payload, pop: true } };
  },
  getInitialURL: async () => {
    const url = addressOf(Notifications.getLastNotificationResponse());
    if (url === null) return Linking.getInitialURL();
    // Or a reload would open it again
    Notifications.clearLastNotificationResponse();
    return url;
  },
  subscribe: (open) => {
    const link = Linking.addEventListener("url", ({ url }) => open(url));
    const tap = Notifications.addNotificationResponseReceivedListener((response) => {
      const url = addressOf(response);
      if (url !== null) open(url);
    });
    return () => {
      link.remove();
      tap.remove();
    };
  },
};

/** The splash screen would hide the text of StoreGate. */
const open = (again?: boolean) =>
  openFile(again).catch((error: unknown) => {
    void SplashScreen.hideAsync();
    throw error;
  });

export function App() {
  const { dark } = useTheme();
  useEffect(() => NavigationBar.setStyle(dark ? "light" : "dark"), [dark]);
  return (
    <GestureHandlerRootView style={styles.app}>
      <SafeAreaProvider>
        <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
        <ToastProvider>
          <StoreGate open={open}>
            {(store, openAgain, count) => (
              <LiveServices store={store} openAgain={openAgain}>
                <Screens store={store} linking={count === 1 ? linking : LATER_LINKING} />
              </LiveServices>
            )}
          </StoreGate>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** The link that started the app was for its first start, so it opens nothing again. */
const LATER_LINKING = { ...linking, getInitialURL: () => null };

/** The app opens without the running workout then, and gets it when it is read. */
const LONGEST_WAIT = 5000;

function Screens({ store, linking }: { store: LocalStore; linking: typeof LINKING }) {
  const { dark, colors } = useTheme();
  const { workout } = useServices();
  const [started, setStarted] = useState<boolean | "failed" | null>(null);
  useEffect(() => {
    let late: ReturnType<typeof setTimeout> | undefined;
    const waited = new Promise((resolve) => {
      late = setTimeout(resolve, LONGEST_WAIT);
    });
    const isStarted = liveSettings(store).started();
    // The theme comes before the screens, or they would show in the other one first
    const themed = isStarted
      .then(() => liveSettings(store).training())
      .then(({ dark }) => {
        // Without a choice the phone says it
        if (dark !== null) Appearance.setColorScheme(dark ? "dark" : "light");
      })
      .catch((error: unknown) => addLog(`[Lifting] Could not set the theme: ${error}`, "ERROR"));
    // Only `started()` tells who is new, so it has no longest wait
    Promise.all([isStarted, Promise.race([workout.resume(), waited]), themed]).then(
      ([hasStarted]) => setStarted(hasStarted),
      (error: unknown) => {
        addLog(`[Lifting] Could not read whether the person is new: ${error}`, "ERROR");
        void SplashScreen.hideAsync();
        setStarted("failed");
      },
    );
    return () => clearTimeout(late);
  }, [store, workout]);
  useEffect(() => void liveConnection(store).onStart(), [store]);
  if (started === null) return null;
  if (started === "failed") return <StoreProblem />;
  const theme = {
    ...DefaultTheme,
    dark,
    colors: {
      ...DefaultTheme.colors,
      primary: colors.action,
      background: colors.bg,
      card: colors.bg,
      text: colors.ink,
      border: colors.line,
    },
  };
  return (
    <NavigationContainer
      theme={theme}
      linking={linking}
      onReady={() => void SplashScreen.hideAsync()}
    >
      <SheetHost>
        <BehindSheet>
          <Stack.Navigator
            initialRouteName={started ? "Tabs" : "Welcome"}
            screenOptions={{ headerShown: false }}
          >
            <Stack.Screen name="Tabs" component={Tabs} />
            <Stack.Screen name="Welcome" component={Welcome} />
            <Stack.Screen name="Connect" component={Connect} />
            <Stack.Screen name="Workout" component={Workout} />
            <Stack.Screen name="Swim" component={Swim} />
            <Stack.Screen name="Finish" component={Finish} />
            <Stack.Screen name="Saved" component={Saved} />
            <Stack.Screen name="Exercise" component={Exercise} />
            <Stack.Screen name="ChooseExercise" component={ChooseExercise} />
            <Stack.Screen name="License" component={License} />
            <Stack.Screen name="Builder" component={Builder} />
            <Stack.Screen name="PoolRoutine" component={PoolRoutine} />
            <Stack.Screen name="Plans" component={Plans} />
            <Stack.Screen name="Ready" component={Ready} />
            <Stack.Screen name="ImportPlan" component={ImportPlan} />
            <Stack.Screen name="ImportHevy" component={ImportHevy} />
            <Stack.Screen name="YourBody" component={YourBody} />
            <Stack.Screen name="Cardio" component={Cardio} />
            <Stack.Screen name="CardioRoutine" component={CardioRoutine} />
            <Stack.Screen name="CardioRun" component={CardioRun} />
          </Stack.Navigator>
        </BehindSheet>
      </SheetHost>
    </NavigationContainer>
  );
}

/** The names of the tabs stay on one line, side by side. */
const TAB_GROWS = 1.2;

/** The first screen is drawn by then. */
const EXERCISES_AFTER = 300;

function Tabs() {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  // The bar has a fixed height, so it grows with the text here.
  const bar = 52 + 19 * Math.min(fontScale, TAB_GROWS) + bottom;
  const [workoutBar, setWorkoutBar] = useState(0);
  const [onTrain, setOnTrain] = useState(true);
  useToastAbove(useIsFocused() ? bar + workoutBar + (onTrain ? PLUS_TOP : 0) : 0, true);
  // Exercises is made before anyone opens it, with the pictures of its first rows.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // In a transition, so a tap is drawn first.
    const soon = setTimeout(() => startTransition(() => setReady(true)), EXERCISES_AFTER);
    return () => clearTimeout(soon);
  }, []);
  return (
    <Tab.Navigator
      // Back goes to the tab before, so from a muscle's exercises to Progress.
      backBehavior="history"
      screenListeners={{ state: ({ data }) => setOnTrain(data.state.index === 0) }}
      tabBar={(props) => (
        <View>
          <WorkoutBar onHeight={setWorkoutBar} />
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={{
        headerShown: false,
        tabBarInactiveTintColor: colors.ink2,
        tabBarLabelPosition: "below-icon",
        tabBarStyle: { height: bar },
        tabBarIconStyle: styles.tabIcon,
        // The label of the library sets a fontWeight.
        tabBarLabel: ({ color, children }) => (
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={TAB_GROWS}
            style={[styles.tabName, { color }]}
          >
            {children}
          </Text>
        ),
      }}
    >
      <Tab.Screen
        name="Train"
        component={Train}
        options={{ tabBarIcon: ({ color }) => <Icon name="dumbbell" color={color} /> }}
      />
      <Tab.Screen
        name="Exercises"
        component={Exercises}
        options={{
          lazy: !ready,
          tabBarIcon: ({ color }) => <Icon name="search" color={color} />,
        }}
      />
      <Tab.Screen
        name="Progress"
        component={Progress}
        options={{ tabBarIcon: ({ color }) => <Icon name="chart-column" color={color} /> }}
      />
      <Tab.Screen
        name="Settings"
        component={Settings}
        options={{ tabBarIcon: ({ color }) => <Icon name="settings" color={color} /> }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  tabIcon: { marginTop: 3 },
  tabName: { fontFamily: FONT.semibold, fontSize: 13 },
});
