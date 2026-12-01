import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "react-native";

import { ConsentCheckbox } from "@/components/auth/ConsentCheckbox";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { Note } from "@/components/Note";
import { ProfileFields } from "@/components/ProfileFields";
import { ChoiceGroup } from "@/components/routine/ChoiceGroup";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useSaveContext } from "@/hooks/homeContext";
import type { Profile } from "@/hooks/useProfile";
import { CONCERNS, concernLabel, type Concern } from "@/lib/concerns";
import { joinCity, splitCity } from "@/lib/profileCity";
import { useHealthConsent } from "@/lib/session";

// Same ceiling as the API (MAX_NOTE): the input stops there instead of a 422.
const MAX_NOTE = 500;

type ContextSheetProps = {
  visible: boolean;
  onClose: () => void;
  context: Profile;
  /** Shown on top, e.g. why the sheet opened instead of the analysis. */
  hint?: string;
};

/** Edit what the user observes (chips and free text) and their skin profile (PUT /context). */
export function ContextSheet({ visible, onClose, ...form }: ContextSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Mounted per opening: the draft starts from the saved text, with no stale error. */}
      {visible ? <ContextForm onClose={onClose} {...form} /> : null}
    </Modal>
  );
}

function ContextForm({ onClose, context, hint }: Omit<ContextSheetProps, "visible">) {
  const save = useSaveContext();
  const { t } = useTranslation();
  const [draft, setDraft] = useState({ ...context, ...splitCity(context.profile) });
  // Asked once, the first time symptoms are written: the API keeps none without it.
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  const toggle = (key: Concern) =>
    setDraft((d) => ({
      ...d,
      concerns: d.concerns.includes(key) ? d.concerns.filter((c) => c !== key) : [...d.concerns, key],
    }));
  const submit = () =>
    save.mutate(
      {
        concerns: draft.concerns,
        symptoms: draft.symptoms,
        profile: joinCity(draft.profile, draft.city),
        consent: needsConsent,
      },
      { onSuccess: onClose },
    );

  return (
    <Sheet title={t("home.context.title")} onClose={onClose}>
      {hint ? <Note>{hint}</Note> : null}
      <ChoiceGroup
        label={t("home.observed.title")}
        choices={CONCERNS.map((concern) => ({
          label: concernLabel(concern),
          selected: draft.concerns.includes(concern),
          onPress: () => toggle(concern),
        }))}
      />
      <FormLabel
        label={t("home.context.note")}
        guide={t("home.context.noteGuide")}
      >
        <Field
          accessibilityLabel={t("home.context.note")}
          value={draft.symptoms}
          onChangeText={(text) => setDraft((d) => ({ ...d, symptoms: text }))}
          maxLength={MAX_NOTE}
          multiline
          numberOfLines={3}
          style={{ minHeight: 88, textAlignVertical: "top" }}
        />
        <Text variant="cap" tone="ink3" className="self-end tabular-nums">
          {`${draft.symptoms.length} / ${MAX_NOTE}`}
        </Text>
      </FormLabel>
      <ProfileFields
        label={t("home.context.profile")}
        value={draft}
        onChange={({ profile, city }) => setDraft((d) => ({ ...d, profile, city }))}
      />
      {needsConsent ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
      <ErrorText error={save.error} />
      <Button label={t("common.save")} onPress={submit} disabled={needsConsent && !consent} loading={save.isPending} />
    </Sheet>
  );
}
