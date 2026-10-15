import type { ReactNode } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Text } from "@/components/Text";

type TrialHeaderProps = {
  title: string;
  subtitle: string;
  onClose: () => void;
  closeLabel: string;
  /** Under the title row: what the trial does to the routine. */
  children?: ReactNode;
};

/**
 * The mockup's .lab: the head of a trial's sheet, full width in the accent's pale tint,
 * so a trial never passes for the routine. Pass `topInset={false}` to its Screen: the
 * tint runs up under the status bar when the sheet is a full screen (Android, web).
 */
export function TrialHeader({ title, subtitle, onClose, closeLabel, children }: TrialHeaderProps) {
  const insets = useSafeAreaInsets();
  // Only iOS presents the route as a sheet, below the status bar, that a swipe down
  // closes: no grabber nor sheet top elsewhere.
  const sheet = Platform.OS === "ios";
  return (
    <View className="shrink-0 gap-3 bg-accent-soft pb-[18px] pl-5 pr-2.5" style={{ paddingTop: (sheet ? 0 : insets.top) + 6 }}>
      {sheet ? <View aria-hidden className="h-[5px] w-[38px] self-center rounded-full bg-accent opacity-40" /> : null}
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-accent">
          <Icon name="flask" size={20} className="text-on-ink" />
        </View>
        <View className="min-w-0 flex-1 gap-px">
          <Text variant="title">{title}</Text>
          <Text variant="cap">{subtitle}</Text>
        </View>
        <IconButton icon="close" size={20} label={closeLabel} onPress={onClose} className="bg-surface" />
      </View>
      {children ? (
        <Text variant="callout" className="pr-2.5">
          {children}
        </Text>
      ) : null}
    </View>
  );
}
