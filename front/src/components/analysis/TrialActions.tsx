import { router } from "expo-router";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { useAbandonTrial, useAdoptVersion } from "@/hooks/versionMutations";

// Back to the tab under the modal, rather than a second Routine stacked on top.
const toRoutine = () => router.dismissTo("/routine");

/** Under a trial's evaluation (V2F-05): adopt it or abandon it, nothing else. */
export function TrialActions({ trial }: { trial: number }) {
  const adopt = useAdoptVersion();
  const abandon = useAbandonTrial();
  return (
    <>
      <ErrorText error={adopt.error ?? abandon.error} />
      <Button
        label="Adopter"
        onPress={() => adopt.mutate(trial, { onSuccess: toRoutine })}
        loading={adopt.isPending}
        disabled={abandon.isPending}
      />
      <Button
        label="Abandonner l’essai"
        variant="quiet"
        onPress={() => abandon.mutate(trial, { onSuccess: toRoutine })}
        loading={abandon.isPending}
        disabled={adopt.isPending}
      />
    </>
  );
}
