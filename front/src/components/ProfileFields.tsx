import { useTranslation } from "react-i18next";

import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";

// The API caps the stored profile at 2000 characters (MAX_TEXT): leave room for the city line.
const MAX_CITY = 80;
const MAX_PROFILE = 2000 - MAX_CITY - "\nVille : ".length;

type ProfileFieldsProps = {
  value: { profile: string; city: string };
  onChange: (value: { profile: string; city: string }) => void;
  label?: string;
};

/** The skin profile, with the questions that make it useful, and the city on its own field. */
export function ProfileFields({ value, onChange, label: customLabel }: ProfileFieldsProps) {
  const { t } = useTranslation();
  const label = customLabel ?? t("account.profileFields.label");
  return (
    <>
      <FormLabel
        label={label}
        guide={t("account.profileFields.guide")}
      >
        <Field
          accessibilityLabel={label}
          placeholder={t("account.profileFields.placeholder")}
          value={value.profile}
          onChangeText={(profile) => onChange({ ...value, profile })}
          multiline
          maxLength={MAX_PROFILE}
          style={{ minHeight: 88, textAlignVertical: "top" }}
        />
      </FormLabel>
      <FormLabel label={t("account.profileFields.cityLabel")} hint={t("account.profileFields.cityHint")}>
        <Field
          accessibilityLabel={t("account.profileFields.cityLabel")}
          placeholder={t("account.profileFields.cityPlaceholder")}
          value={value.city}
          onChangeText={(city) => onChange({ ...value, city })}
          maxLength={MAX_CITY}
          autoComplete="off"
        />
      </FormLabel>
    </>
  );
}
