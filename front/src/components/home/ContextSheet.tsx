import { useState } from "react";
import { Modal } from "react-native";

import { ConsentCheckbox } from "@/components/auth/ConsentCheckbox";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { Note } from "@/components/Note";
import { ProfileFields } from "@/components/ProfileFields";
import { Sheet } from "@/components/Sheet";
import { useSaveContext } from "@/hooks/homeContext";
import { joinCity, splitCity } from "@/lib/profileCity";
import { useHealthConsent } from "@/lib/session";

// Same ceiling as the API (MAX_TEXT): the input stops there instead of a 422.
const MAX_CHARS = 2000;

type ContextSheetProps = {
  visible: boolean;
  onClose: () => void;
  symptoms: string;
  profile: string;
  /** Shown on top, e.g. why the sheet opened instead of the analysis. */
  hint?: string;
};

/** Edit what the user observes and their skin profile (PUT /context). */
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
  symptoms,
  profile,
  hint,
}: Omit<ContextSheetProps, "visible">) {
  const save = useSaveContext();
  const [draft, setDraft] = useState({ symptoms, ...splitCity(profile) });
  // Asked once, the first time symptoms are written: the API keeps none without it.
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  const submit = () =>
    save.mutate(
      { symptoms: draft.symptoms, profile: joinCity(draft.profile, draft.city), consent: needsConsent },
      { onSuccess: onClose },
    );

  return (
    <Sheet title="Modifier mes symptômes" onClose={onClose}>
      {hint ? <Note>{hint}</Note> : null}
      <FormLabel
        label="Ce que tu observes sur ta peau"
        guide="Quoi, et où sur le visage ? Depuis quand ? À quel moment c’est pire : le matin, le soir, après un produit ?"
      >
        <Field
          accessibilityLabel="Ce que tu observes sur ta peau"
          value={draft.symptoms}
          onChangeText={(text) => setDraft((d) => ({ ...d, symptoms: text }))}
          placeholder="Petits boutons sur le menton depuis deux mois. Joues qui tiraillent après la douche."
          maxLength={MAX_CHARS}
          multiline
          style={{ minHeight: 88, textAlignVertical: "top" }}
        />
      </FormLabel>
      <ProfileFields
        label="Profil de peau · facultatif"
        value={draft}
        onChange={({ profile, city }) => setDraft((d) => ({ ...d, profile, city }))}
      />
      {needsConsent ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
      <ErrorText error={save.error} />
      <Button label="Enregistrer" onPress={submit} disabled={needsConsent && !consent} loading={save.isPending} />
    </Sheet>
  );
}
