import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "./Icon";

const TAB_ICONS: Record<string, IconName> = { index: "skin", routine: "routine", chat: "chat" };

/** The mockup's .tabbar: Ma peau, Routine, Chat. Labels come from each screen's title. */
export function TabBar({ state, descriptors, navigation, hidden = [] }: BottomTabBarProps & { hidden?: string[] }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      className="shrink-0 flex-row border-t border-line bg-bg px-5 pt-1.5"
      style={{ paddingBottom: Math.max(insets.bottom, 8) }}
    >
      {state.routes.map((route, index) => {
        if (hidden.includes(route.name)) return null;
        const on = state.index === index;
        const label = descriptors[route.key].options.title ?? route.name;
        const color = on ? "text-ink" : "text-ink3";
        const onPress = () => {
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!on && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: on }}
            onPress={onPress}
            className="min-h-[49px] flex-1 items-center gap-[3px] pt-0.5"
          >
            <View className={`h-[30px] w-14 items-center justify-center rounded-[15px] ${on ? "bg-sunken" : ""}`}>
              <Icon name={TAB_ICONS[route.name] ?? "skin"} className={color} />
            </View>
            <Text className={`text-[11px] leading-[14px] ${on ? "font-sans-bold" : "font-sans-medium"} ${color}`}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
