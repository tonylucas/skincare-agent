import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Halo } from "@/components/Halo";
import { Text } from "@/components/Text";

/** No analysis yet: the chat answers from one, so point to Ma peau (layout of V2-Refus-medical). */
export function ChatEmpty() {
  const { t } = useTranslation();
  return (
    <View className="gap-5 pt-10">
      <Halo icon="chat" />
      <Text variant="display">{t("chat.empty.title")}</Text>
      <Text>{t("chat.empty.body")}</Text>
    </View>
  );
}
