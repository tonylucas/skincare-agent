import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Halo } from "@/components/Halo";
import { Text } from "@/components/Text";

/**
 * CopilotChat's welcome screen (its `welcomeScreen` slot), shown on a thread with no
 * message yet: what the chat can do, then CopilotChat's own openers and input.
 */
export function ChatWelcome({ input, suggestionView }: { input: ReactElement; suggestionView: ReactElement }) {
  const { t } = useTranslation();
  return (
    <View className="flex-1 pb-4">
      <View className="flex-1 justify-center gap-5 px-5">
        <Halo icon="chat" />
        <Text variant="display">{t("chat.labels.welcome")}</Text>
        <Text>{t("chat.welcome.body")}</Text>
      </View>
      {/* The input carries its own side padding: the openers line up with it. */}
      <View className="gap-3">
        <View className="px-4">{suggestionView}</View>
        {input}
      </View>
    </View>
  );
}
