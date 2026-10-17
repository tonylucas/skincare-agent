import { Tabs } from "expo-router";

import { TabBar } from "@/components/TabBar";
import { useIsMinor } from "@/hooks/useProfile";

export default function TabsLayout() {
  // Under 18: no Chat tab (the API refuses the chat anyway).
  const minor = useIsMinor();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} hidden={minor ? ["chat"] : []} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: "Ma peau" }} />
      <Tabs.Screen name="routine" options={{ title: "Routine" }} />
      <Tabs.Screen name="chat" options={{ title: "Chat" }} />
    </Tabs>
  );
}
