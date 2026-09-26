import { Text as NativeText, View } from "react-native";

import { Icon } from "./Icon";
import { Text } from "./Text";

export type Step = { label: string; caption?: string; state: "todo" | "current" | "done" };

const STATE_WORDS: Record<Step["state"], string> = { todo: "à venir", current: "en cours", done: "terminée" };

/** The mockup's .steps: numbered stages of a running analysis. */
export function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <View className="gap-0.5">
      {steps.map((step, i) => (
        <View
          key={step.label}
          accessible
          accessibilityLabel={`Étape ${i + 1}, ${STATE_WORDS[step.state]} : ${step.label}${step.caption ? `, ${step.caption}` : ""}`}
          className="min-h-14 flex-row items-center gap-3.5"
        >
          <Marker index={i + 1} state={step.state} />
          <View className="flex-1">
            <Text tone={step.state === "todo" ? "ink2" : "ink"} strong={step.state === "current"}>
              {step.label}
            </Text>
            {step.caption ? (
              <Text variant="cap" className="tabular-nums">
                {step.caption}
              </Text>
            ) : null}
          </View>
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
