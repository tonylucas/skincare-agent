import { router } from "expo-router";
import { View } from "react-native";

import { Note } from "@/components/Note";
import { TextLink } from "@/components/TextLink";
import { useRoutineDraft } from "@/hooks/useRoutineDraft";

/** Ma peau, while the routine has unsaved changes: the analysis reads the saved version. */
export function UnsavedRoutine() {
  const { dirty } = useRoutineDraft();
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
