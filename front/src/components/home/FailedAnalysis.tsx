import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { serverText } from "@/api/errors";
import type { IconName } from "@/components/Icon";
import { Note } from "@/components/Note";
import { TextLink } from "@/components/TextLink";
import { useAccountQuotas } from "@/hooks/accountQuotas";

type FailedAnalysisProps = {
  error: string | null;
  onRetry: () => void;
  label?: string;
  icon?: IconName;
};

/**
 * Ma peau, when the latest analysis job failed (or was interrupted, or was refused). The
 * job's `error` is a server code (a failure, an interruption, a quota refusal), shown in the
 * app's language, or a sentence shown as is: an older row's, or the model's for a doctor's sign.
 */
export function FailedAnalysis({
  error,
  onRetry,
  label,
  icon = "retry",
}: FailedAnalysisProps) {
  const { t } = useTranslation();
  const quotas = useAccountQuotas();
  return (
    <View>
      <Note icon={icon}>{error ? serverText(error, { limit: quotas.data?.analyses.limit }) : t("home.failed.message")}</Note>
      <TextLink label={label ?? t("home.failed.retry")} small onPress={onRetry} />
    </View>
  );
}
