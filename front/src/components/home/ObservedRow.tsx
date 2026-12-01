import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Plate } from "@/components/Plate";
import { Text } from "@/components/Text";
import { summarizeObserved } from "@/lib/concerns";

type ObservedRowProps = { concerns: readonly string[]; symptoms: string; onEdit: () => void };

/** "Ce que tu observes": the checked chips and the note, and "Modifier" to open the edit sheet. */
export function ObservedRow({ concerns, symptoms, onEdit }: ObservedRowProps) {
  const { t } = useTranslation();
  const summary = summarizeObserved(concerns, symptoms);
  const empty = !summary;
  const shown = empty ? t("home.observed.empty") : summary;
  return (
    <Plate>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("home.observed.label", { observed: shown })}
        onPress={onEdit}
        className="min-h-16 w-full flex-row items-center gap-3 py-3 pl-[18px] pr-4 active:opacity-70"
      >
        <View className="flex-1 gap-0.5">
          <Text variant="cap">{t("home.observed.title")}</Text>
          <Text
            variant="callout"
            tone={empty ? "ink2" : "ink"}
            numberOfLines={3}
          >
            {shown}
          </Text>
        </View>
        <Text variant="callout" tone="accent" strong>
          {t("common.edit")}
        </Text>
      </Pressable>
    </Plate>
  );
}
