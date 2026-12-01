import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";

import { TabBar } from "@/components/TabBar";

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: t("common.tabs.home") }} />
      <Tabs.Screen name="routine" options={{ title: t("common.tabs.routine") }} />
      <Tabs.Screen name="chat" options={{ title: t("common.tabs.chat") }} />
    </Tabs>
  );
}
