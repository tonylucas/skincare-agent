import { Text as NativeText, View } from "react-native";

import type { Cause } from "@/api/types";
import { Plate } from "@/components/Plate";
import { PlateItem } from "@/components/PlateItem";
import { Text } from "@/components/Text";

import { Section } from "./Section";

type CauseListProps = { title: string; causes: readonly Cause[] };

/** "Ce qui l'explique": each cause with its likelihood (filled dot = probable). */
export function CauseList({ title, causes }: CauseListProps) {
  if (!causes.length) return null;
  return (
    <Section title={title}>
      <Plate>
        {causes.map((cause, i) => (
          <CauseItem key={i} cause={cause} />
        ))}
      </Plate>
    </Section>
  );
}

/** One cause, as an item of a Plate. */
export function CauseItem({ cause }: { cause: Cause }) {
  return (
    <PlateItem className="gap-1">
      <View className="flex-row items-start justify-between gap-2">
        <Text variant="callout" strong className="flex-1">
          {cause.label}
        </Text>
        <Likelihood value={cause.likelihood ?? "possible"} />
      </View>
      {cause.detail ? <Text variant="cap">{cause.detail}</Text> : null}
    </PlateItem>
  );
}

function Likelihood({ value }: { value: Cause["likelihood"] }) {
  const probable = value === "probable";
  return (
    <View className="flex-row items-center gap-1.5">
      <View
        aria-hidden
        className={`h-2.5 w-2.5 rounded-[5px] ${probable ? "bg-ink" : "border-[1.5px] border-ink2"}`}
      />
      <NativeText className="font-sans-semibold text-[13px] leading-[18px] text-ink2">
        {probable ? "Probable" : "Possible"}
      </NativeText>
    </View>
  );
}
