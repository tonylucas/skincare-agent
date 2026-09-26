import { router } from "expo-router";
import { View } from "react-native";

import { Note } from "@/components/Note";
import { TextLink } from "@/components/TextLink";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";

/** Ma peau, while the routine has unsaved changes: the analysis reads the saved version. */
export function UnsavedRoutine() {
  const { dirty } = useRoutineWeek();
  if (!dirty) return null;
  return (
    <View>
      <Note>
        Ta routine a des modifications non enregistrées. L’analyse se fera sur la version enregistrée.
      </Note>
      <TextLink label="Voir ma routine" small onPress={() => router.push("/routine")} />
    </View>
  );
}
