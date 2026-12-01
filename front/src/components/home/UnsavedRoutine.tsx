import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Note } from "@/components/Note";
import { TextLink } from "@/components/TextLink";
import { useRoutineDraft } from "@/hooks/useRoutineDraft";

/** Ma peau, while the routine has unsaved changes: the analysis reads the saved version. */
export function UnsavedRoutine() {
  const { t } = useTranslation();
  const { dirty } = useRoutineDraft();
  if (!dirty) return null;
  return (
    <View>
      <Note>{t("home.unsaved.message")}</Note>
      <TextLink label={t("home.unsaved.seeRoutine")} small onPress={() => router.push("/routine")} />
    </View>
  );
}
