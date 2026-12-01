import { useTranslation } from "react-i18next";
import { View } from "react-native";

import type { IconName } from "@/components/Icon";
import { Note } from "@/components/Note";
import { TextLink } from "@/components/TextLink";

type FailedAnalysisProps = {
  error: string | null;
  onRetry: () => void;
  label?: string;
  icon?: IconName;
};

/**
 * Ma peau, when the latest analysis job failed (or was interrupted, or was refused). The
 * server's error is already a full sentence (a failure, an interruption, a quota refusal,
 * or what the person described when it is for a doctor): shown as is.
 */
export function FailedAnalysis({
  error,
  onRetry,
  label,
  icon = "retry",
}: FailedAnalysisProps) {
  const { t } = useTranslation();
  return (
    <View>
      <Note icon={icon}>{error ?? t("home.failed.message")}</Note>
      <TextLink label={label ?? t("home.failed.retry")} small onPress={onRetry} />
    </View>
  );
}
