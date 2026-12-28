import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { byId } from "../catalog/types";
import type { LiftingStackParamList } from "../navigation";
import { BackBar } from "../ui/BackBar";
import { Screen } from "../ui/Screen";

/** Only the name for now. */
export function Exercise({
  route,
  navigation,
}: NativeStackScreenProps<LiftingStackParamList, "Exercise">) {
  return (
    <Screen>
      <BackBar title={byId(route.params.id)?.name ?? ""} onBack={navigation.goBack} />
    </Screen>
  );
}
