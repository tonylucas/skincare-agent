import { useState } from "react";
import { Modal } from "react-native";

import { ApiError } from "@/api/errors";
import { BirthDateForm } from "@/components/account/BirthDate";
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
import { CONCERNS, type Concern } from "@/lib/concerns";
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
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {/* Mounted per opening: the draft starts from the saved text, with no stale error. */}
      {visible ? <ContextForm onClose={onClose} {...form} /> : null}
    </Modal>
  );
}

function ContextForm({
  onClose,
  context,
  hint,
}: Omit<ContextSheetProps, "visible">) {
  const save = useSaveContext();
  const [draft, setDraft] = useState({
    ...context,
    ...splitCity(context.profile),
  });
  // Asked once, the first time symptoms are written: the API keeps none without it.
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  const toggle = (key: Concern) =>
    setDraft((d) => ({
      ...d,
      concerns: d.concerns.includes(key)
        ? d.concerns.filter((c) => c !== key)
        : [...d.concerns, key],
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
    <Sheet title="Modifier ce que tu observes" onClose={onClose}>
      {hint ? <Note>{hint}</Note> : null}
      <ChoiceGroup
        label="Ce que tu observes"
        choices={CONCERNS.map(({ key, label }) => ({
          label,
          selected: draft.concerns.includes(key),
          onPress: () => toggle(key),
        }))}
      />
      <FormLabel
        label="Autre chose à ajouter ?"
        guide="Facultatif. Par exemple : des taches, des rides, quand ça arrive, ce que tu as déjà essayé."
      >
        <Field
          accessibilityLabel="Autre chose à ajouter ?"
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
        label="Profil de peau · facultatif"
        value={draft}
        onChange={({ profile, city }) =>
          setDraft((d) => ({ ...d, profile, city }))
        }
      />
      {needsConsent ? (
        <ConsentCheckbox checked={consent} onChange={setConsent} />
      ) : null}
      {/* Health data is kept for adults only: the date is asked once here, then the save goes on. */}
      {save.error instanceof ApiError &&
      save.error.code === "birth_date_required" ? (
        <BirthDateForm onSaved={submit} />
      ) : (
        <>
          <ErrorText error={save.error} />
          <Button
            label="Enregistrer"
            onPress={submit}
            disabled={needsConsent && !consent}
            loading={save.isPending}
          />
        </>
      )}
    </Sheet>
  );
}
