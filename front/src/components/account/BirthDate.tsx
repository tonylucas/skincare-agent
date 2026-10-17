import { useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { useSetBirthDate } from "@/hooks/accountMutations";
import { EMPTY_BIRTH_DATE, birthDateIso, type BirthDateInput } from "@/lib/birthDate";

const PARTS = [
  { key: "day", label: "Jour", placeholder: "JJ", length: 2, className: "flex-1" },
  { key: "month", label: "Mois", placeholder: "MM", length: 2, className: "flex-1" },
  { key: "year", label: "Année", placeholder: "AAAA", length: 4, className: "flex-[1.6]" },
] as const;

type BirthDateFieldsProps = { value: BirthDateInput; onChange: (value: BirthDateInput) => void };

/** Day, month and year as three number fields: no date picker to add, the same on web and native. */
export function BirthDateFields({ value, onChange }: BirthDateFieldsProps) {
  return (
    <FormLabel label="Ta date de naissance">
      <View className="flex-row gap-2.5">
        {PARTS.map((part) => (
          <View key={part.key} className={part.className}>
            <Field
              accessibilityLabel={`${part.label} de naissance`}
              value={value[part.key]}
              onChangeText={(text) => onChange({ ...value, [part.key]: text.replace(/\D/g, "") })}
              placeholder={part.placeholder}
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

/** The fields and their own button, on the account screen of an account opened before the date was asked. */
export function BirthDateForm() {
  const [value, setValue] = useState(EMPTY_BIRTH_DATE);
  const save = useSetBirthDate();
  const iso = birthDateIso(value);
  return (
    <View className="gap-4">
      <BirthDateFields value={value} onChange={setValue} />
      <ErrorText error={save.error} />
      <Button
        label="Enregistrer"
        disabled={!iso}
        loading={save.isPending}
        onPress={() => iso && save.mutate(iso)}
      />
    </View>
  );
}
