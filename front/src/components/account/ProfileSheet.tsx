import { useState } from "react";
import { Modal } from "react-native";

import { ConsentCheckbox } from "@/components/auth/ConsentCheckbox";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { ProfileFields } from "@/components/ProfileFields";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useSaveContext } from "@/hooks/homeContext";
import { joinCity, splitCity } from "@/lib/profileCity";
import { useHealthConsent } from "@/lib/session";

type ProfileSheetProps = { profile: string; symptoms: string; onClose: () => void };

/** Edits the free-text skin profile, keeping the symptoms as they are. */
export function ProfileSheet({ profile, symptoms, onClose }: ProfileSheetProps) {
  const [draft, setDraft] = useState(() => splitCity(profile));
  const save = useSaveContext();
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title="Profil de peau" onClose={onClose}>
        <Text variant="callout" tone="ink2">
          Chaque précision affine les conseils. Jamais de nom ni de coordonnées.
        </Text>
        <ProfileFields value={draft} onChange={setDraft} />
        {needsConsent ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
        <ErrorText error={save.error} />
        <Button
          label="Enregistrer"
          disabled={needsConsent && !consent}
          loading={save.isPending}
          onPress={() =>
            save.mutate({ profile: joinCity(draft.profile, draft.city), symptoms, consent: needsConsent }, { onSuccess: onClose })
          }
        />
      </Sheet>
    </Modal>
  );
}
