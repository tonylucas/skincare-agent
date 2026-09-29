import { useState } from "react";
import { Modal } from "react-native";

import { ConsentCheckbox } from "@/components/auth/ConsentCheckbox";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { Note } from "@/components/Note";
import { Sheet } from "@/components/Sheet";
import { useSaveContext } from "@/hooks/homeContext";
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
  const [draft, setDraft] = useState({ symptoms, profile });
  // Asked once, the first time symptoms are written: the API keeps none without it.
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  const submit = () => save.mutate({ ...draft, consent: needsConsent }, { onSuccess: onClose });

  return (
    <Sheet title="Modifier mes symptômes" onClose={onClose}>
      {hint ? <Note>{hint}</Note> : null}
      <Area
        label="Ce que tu observes sur ta peau"
        value={draft.symptoms}
        onChange={(text) => setDraft((d) => ({ ...d, symptoms: text }))}
        placeholder="Peau grasse, pores dilatés, rougeurs le soir…"
      />
      <Area
        label="Profil de peau · facultatif"
        value={draft.profile}
        onChange={(text) => setDraft((d) => ({ ...d, profile: text }))}
        placeholder="Type de peau, sensibilités, allergies connues…"
      />
      {needsConsent ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
      <ErrorText error={save.error} />
      <Button label="Enregistrer" onPress={submit} disabled={needsConsent && !consent} loading={save.isPending} />
    </Sheet>
  );
}

type AreaProps = {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
};

function Area({ label, value, onChange, placeholder }: AreaProps) {
  return (
    <FormLabel label={label}>
      <Field
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        maxLength={MAX_CHARS}
        multiline
        style={{ minHeight: 88, textAlignVertical: "top" }}
      />
    </FormLabel>
  );
}
