import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { byId } from "../catalog/types";
import type { LiftingStackParamList } from "../navigation";
import { useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";

/** Only the name for now. */
export function Exercise({
  route,
  navigation,
}: NativeStackScreenProps<LiftingStackParamList, "Exercise">) {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: top, backgroundColor: colors.bg }]}>
      <BackBar title={byId(route.params.id)?.name ?? ""} onBack={navigation.goBack} />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
