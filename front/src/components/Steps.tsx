import { useTranslation } from "react-i18next";
import { Pressable, Text as NativeText, View } from "react-native";

import { Icon } from "./Icon";
import { Text } from "./Text";

export type Step = {
  label: string;
  caption?: string;
  state: "todo" | "current" | "done" | "paused";
  /** A link at the end of the row, e.g. "Voir" or "Modifier". */
  action?: { label: string; onPress: () => void };
};

/** The mockup's .steps: numbered stages of a running analysis. */
export function Steps({ steps }: { steps: readonly Step[] }) {
  const { t } = useTranslation();
  return (
    <View className="gap-0.5">
      {steps.map((step, i) => (
        <View key={step.label} className="min-h-14 flex-row items-center">
          <View
            accessible
            accessibilityLabel={t("common.steps.label", {
              number: i + 1,
              state: t(`common.steps.states.${step.state}`),
              label: step.label,
              caption: step.caption ? `, ${step.caption}` : "",
            })}
            className="flex-1 flex-row items-center gap-3.5"
          >
            <Marker index={i + 1} state={step.state} />
            <View className="flex-1">
              <Text tone={step.state === "todo" ? "ink2" : "ink"} strong={step.state === "current" || step.state === "paused"}>
                {step.label}
              </Text>
              {step.caption ? (
                <Text variant="cap" className="tabular-nums">
                  {step.caption}
                </Text>
              ) : null}
            </View>
          </View>
          {step.action ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.steps.action", { action: step.action.label, label: step.label })}
              onPress={step.action.onPress}
              className="min-h-11 justify-center pl-2 active:opacity-60"
            >
              <Text variant="callout" tone="accent" strong>
                {step.action.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Marker({ index, state }: { index: number; state: Step["state"] }) {
  if (state === "done") {
    return (
      <View className="h-[30px] w-[30px] items-center justify-center rounded-full bg-high-soft">
        <Icon name="check" size={16} className="text-high" />
      </View>
    );
  }
  if (state === "paused") {
    return (
      <View className="h-[30px] w-[30px] items-center justify-center rounded-full border-[1.5px] border-accent bg-accent-soft">
        <Icon name="pause" size={16} className="text-accent" />
      </View>
    );
  }
  const on = state === "current";
  return (
    <View
      className={`h-[30px] w-[30px] items-center justify-center rounded-full ${
        on ? "bg-accent" : "border-[1.5px] border-line"
      }`}
    >
      <NativeText className={`font-sans-bold text-[14px] ${on ? "text-on-ink" : "text-ink2"}`}>{index}</NativeText>
    </View>
  );
}
