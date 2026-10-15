import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn, SlideInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Text } from "@/components/Text";

// A drag past this distance, or flung faster than this, closes the sheet.
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 800;

type TrialSheetProps = {
  title: string;
  subtitle: string;
  onClose: () => void;
  closeLabel: string;
  /** Under the title row: what the trial does to the routine. */
  note?: string;
  /** The sheet's body: a Screen with `topInset={false}` and no header. */
  children: ReactNode;
};

/**
 * The mockup's .sheetv and .lab: a trial drawn as a sheet over the routine, dimmed behind
 * it, its head full width in the accent's pale tint so a trial never passes for the
 * routine. Dragging the head down closes it, like the cross. Present its route as a
 * transparentModal, so the routine shows through.
 */
export function TrialSheet({ title, subtitle, onClose, closeLabel, note, children }: TrialSheetProps) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const drag = useSharedValue(0);
  // JS callbacks: closing navigates, and the drag only moves one view.
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY(8)
    .onUpdate((e) => {
      drag.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        // Slides out, then leaves: the routine is already there behind it.
        drag.value = withTiming(height, { duration: 200 }, (done) => done && scheduleOnRN(onClose));
      } else drag.value = withSpring(0);
    });
  const dragged = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  // The scrim lifts as the sheet goes down.
  const dimmed = useAnimatedStyle(() => ({ opacity: 1 - Math.min(drag.value / height, 1) }));

  return (
    <View className="flex-1" style={{ paddingTop: insets.top + 10 }}>
      {/* NativeWind does not style Animated.View: the looks sit on the Views inside. */}
      <Animated.View aria-hidden entering={FadeIn} style={[{ position: "absolute", inset: 0 }, dimmed]}>
        <View className="flex-1 bg-scrim" />
      </Animated.View>
      <Animated.View entering={SlideInDown.duration(280)} style={[{ flex: 1 }, dragged]}>
        <View className="flex-1 overflow-hidden rounded-t-2xl bg-bg">
          <GestureDetector gesture={pan}>
            <View className="shrink-0 gap-3 bg-accent-soft pb-[18px] pl-5 pr-2.5 pt-1.5">
              <View aria-hidden className="h-[5px] w-[38px] self-center rounded-full bg-accent opacity-40" />
              <View className="flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-full bg-accent">
                  <Icon name="flask" size={20} className="text-on-ink" />
                </View>
                <View className="min-w-0 flex-1 gap-px">
                  <Text variant="title" className="text-[28px] leading-[30px]">
                    {title}
                  </Text>
                  <Text variant="cap">{subtitle}</Text>
                </View>
                <IconButton icon="close" size={20} label={closeLabel} onPress={onClose} className="bg-surface" />
              </View>
              {note ? (
                <Text variant="callout" className="pr-2.5 leading-[21px]">
                  {note}
                </Text>
              ) : null}
            </View>
          </GestureDetector>
          {children}
        </View>
      </Animated.View>
    </View>
  );
}
