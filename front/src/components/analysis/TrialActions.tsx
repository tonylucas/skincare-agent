import { router, useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { useAbandonTrial, useAdoptVersion } from "@/hooks/versionMutations";

/**
 * Under a trial's evaluation (V2F-05): adopt it or abandon it, nothing else. Until one is
 * chosen, the screen cannot be left (back gesture, Android back): a trial is never pending.
 */
export function TrialActions({ trial, current }: { trial: number; current?: number }) {
  const { t } = useTranslation();
  const adopt = useAdoptVersion();
  const abandon = useAbandonTrial();
  const navigation = useNavigation();
  const decided = useRef(false);
  usePreventRemove(true, ({ data }) => {
    if (decided.current) navigation.dispatch(data.action);
  });
  // Adopted, Routine says which version it replaced (V2F-06).
  const toRoutine = (adopted?: number) => {
    decided.current = true;
    router.dismissTo(adopted ? { pathname: "/routine", params: { adopted } } : "/routine");
  };
  return (
    <>
      <ErrorText error={adopt.error ?? abandon.error} />
      <Button
        label={t("analysis.trialActions.adopt")}
        // Back to the tab under the modal, rather than a second Routine stacked on top.
        onPress={() => adopt.mutate(trial, { onSuccess: () => toRoutine(current) })}
        loading={adopt.isPending}
        disabled={abandon.isPending}
      />
      <Button
        label={t("analysis.trialActions.abandon")}
        variant="quiet"
        onPress={() => abandon.mutate(trial, { onSuccess: () => toRoutine() })}
        loading={abandon.isPending}
        disabled={adopt.isPending}
      />
    </>
  );
}
