import { useState } from "react";
import { Modal } from "react-native";

import { ApiError } from "@/api/errors";
import { BirthDateForm } from "@/components/account/BirthDate";
import { ConsentCheckbox } from "@/components/auth/ConsentCheckbox";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { ProfileFields } from "@/components/ProfileFields";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useSaveContext } from "@/hooks/homeContext";
import type { Profile } from "@/hooks/useProfile";
import { joinCity, splitCity } from "@/lib/profileCity";
import { useHealthConsent } from "@/lib/session";

type ProfileSheetProps = { context: Profile; onClose: () => void };

/** Edits the free-text skin profile, keeping what the user observes as it is. */
export function ProfileSheet({ context, onClose }: ProfileSheetProps) {
  const [draft, setDraft] = useState(() => splitCity(context.profile));
  const save = useSaveContext();
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  const submit = () =>
    save.mutate(
      {
        ...context,
        profile: joinCity(draft.profile, draft.city),
        consent: needsConsent,
      },
      { onSuccess: onClose },
    );
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title="Profil de peau" onClose={onClose}>
        <Text variant="callout" tone="ink2">
          Chaque précision affine les conseils. Jamais de nom ni de coordonnées.
        </Text>
        <ProfileFields value={draft} onChange={setDraft} />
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
              disabled={needsConsent && !consent}
              loading={save.isPending}
              onPress={submit}
            />
          </>
        )}
      </Sheet>
    </Modal>
  );
}
