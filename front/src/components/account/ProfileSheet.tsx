import { useState } from "react";
import { Modal } from "react-native";

import { ConsentCheckbox } from "@/components/auth/ConsentCheckbox";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useSaveContext } from "@/hooks/homeContext";
import { useHealthConsent } from "@/lib/session";

type ProfileSheetProps = { profile: string; symptoms: string; onClose: () => void };

/** Edits the free-text skin profile, keeping the symptoms as they are. */
export function ProfileSheet({ profile, symptoms, onClose }: ProfileSheetProps) {
  const [text, setText] = useState(profile);
  const save = useSaveContext();
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title="Profil de peau" onClose={onClose}>
        <Text variant="callout" tone="ink2">
          Âge, type de peau, climat, grossesse ou allaitement : chaque précision affine les conseils. Jamais de
          nom ni de coordonnées.
        </Text>
        <Field
          accessibilityLabel="Profil de peau"
          placeholder="Ex. 32 ans, peau mixte à grasse, climat sec"
          value={text}
          onChangeText={setText}
          multiline
          maxLength={2000}
          textAlignVertical="top"
          style={{ minHeight: 96 }}
        />
        {needsConsent ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
        <ErrorText error={save.error} />
        <Button
          label="Enregistrer"
          disabled={needsConsent && !consent}
          loading={save.isPending}
          onPress={() =>
            save.mutate({ profile: text.trim(), symptoms, consent: needsConsent }, { onSuccess: onClose })
          }
        />
      </Sheet>
    </Modal>
  );
}
