import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import type { BirthDateInput } from "@/lib/birthDate";

const PARTS = [
  { key: "day", length: 2, className: "flex-1" },
  { key: "month", length: 2, className: "flex-1" },
  { key: "year", length: 4, className: "flex-[1.6]" },
] as const;

type BirthDateFieldsProps = { value: BirthDateInput; onChange: (value: BirthDateInput) => void };

/** Day, month and year as three number fields: no date picker to add, the same on web and native. */
export function BirthDateFields({ value, onChange }: BirthDateFieldsProps) {
  const { t } = useTranslation();
  return (
    <FormLabel label={t("account.birthDate.label")}>
      <View className="flex-row gap-2.5">
        {PARTS.map((part) => (
          <View key={part.key} className={part.className}>
            <Field
              accessibilityLabel={t(`account.birthDate.${part.key}.label`)}
              value={value[part.key]}
              onChangeText={(text) => onChange({ ...value, [part.key]: text.replace(/\D/g, "") })}
              placeholder={t(`account.birthDate.${part.key}.placeholder`)}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={part.length}
            />
          </View>
        ))}
      </View>
    </FormLabel>
  );
}
