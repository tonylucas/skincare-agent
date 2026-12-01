import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "react-native";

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
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => splitCity(context.profile));
  const save = useSaveContext();
  const needsConsent = !useHealthConsent();
  const [consent, setConsent] = useState(false);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title={t("account.profile.sheetTitle")} onClose={onClose}>
        <Text variant="callout" tone="ink2">
          {t("account.profile.sheetIntro")}
        </Text>
        <ProfileFields value={draft} onChange={setDraft} />
        {needsConsent ? <ConsentCheckbox checked={consent} onChange={setConsent} /> : null}
        <ErrorText error={save.error} />
        <Button
          label={t("account.profile.save")}
          disabled={needsConsent && !consent}
          loading={save.isPending}
          onPress={() =>
            save.mutate({ ...context, profile: joinCity(draft.profile, draft.city), consent: needsConsent }, { onSuccess: onClose })
          }
        />
      </Sheet>
    </Modal>
  );
}
