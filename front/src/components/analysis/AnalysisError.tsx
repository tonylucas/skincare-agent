import { router } from "expo-router";
import { View } from "react-native";

import { useTranslation } from "react-i18next";

import { ApiError, serverText } from "@/api/errors";
import { Button } from "@/components/Button";
import { Halo } from "@/components/Halo";
import { Header } from "@/components/Header";
import type { IconName } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useAccountQuotas } from "@/hooks/accountQuotas";
import i18n from "@/i18n";
import { supabase } from "@/lib/supabase";

type Action = "retry" | "retryNow" | "home" | "chat" | "signIn";
type State = {
  icon: IconName;
  title: string;
  /** Body lines; the API's own `detail` when the state has no mockup copy. */
  lines: string[];
  actions: [Action, Action?];
};

// Titles and notes from the V1 state mockups (Etat-*), restyled in V2.
function stateFor(error: Error, limit: number | undefined): State {
  const status = error instanceof ApiError ? error.status : -1;
  const code = error instanceof ApiError ? error.code : undefined;
  switch (status) {
    case 0:
      return {
        icon: "info",
        title: i18n.t("analysis.error.offlineTitle"),
        lines: [error.message, i18n.t("analysis.error.offlineLine")],
        actions: ["retry", "home"],
      };
    case 401:
      return { icon: "info", title: i18n.t("analysis.error.sessionExpiredTitle"), lines: [error.message], actions: ["signIn"] };
    case 429:
      if (code === "rate_limited")
        return {
          icon: "info",
          title: i18n.t("analysis.error.rateLimitedTitle"),
          lines: [error.message],
          actions: ["retry", "home"],
        };
      return {
        icon: "history",
        title: limit ? i18n.t("analysis.error.quotaTitleWithLimit", { limit }) : i18n.t("analysis.error.quotaTitle"),
        lines: [i18n.t("analysis.error.quotaLine")],
        actions: ["home", "chat"],
      };
    case 503:
      return code === "service_busy"
        ? {
            icon: "info",
            title: i18n.t("analysis.error.busyTitle"),
            lines: [i18n.t("analysis.error.busyLine")],
            actions: ["retryNow", "home"],
          }
        : {
            icon: "info",
            title: i18n.t("analysis.error.pausedTitle"),
            lines: [i18n.t("analysis.error.pausedLine")],
            actions: ["home"],
          };
    case 422:
      return { icon: "info", title: i18n.t("analysis.error.notYetTitle"), lines: [error.message], actions: ["home"] };
    default:
      // A failed job's `error` (AnalysisRun) is a server code, or an older row's sentence.
      return {
        icon: "retry",
        title: i18n.t("analysis.error.failedTitle"),
        lines: [serverText(error.message, { limit })],
        actions: ["retry", "home"],
      };
  }
}

type AnalysisErrorProps = { error: Error; meta: string; onRetry: () => void };

/** A failed POST /analyses, by HTTP status (Etat-analyse-echouee, quota, suspendu, hors ligne). */
export function AnalysisError({ error, meta, onRetry }: AnalysisErrorProps) {
  const { t } = useTranslation();
  const quotas = useAccountQuotas();
  const state = stateFor(error, quotas.data?.analyses.limit);
  const run: Record<Action, () => void> = {
    retry: onRetry,
    retryNow: onRetry,
    home: () => router.replace("/"),
    chat: () => router.replace("/chat"),
    // The session guard sends a signed-out user to the sign-in screen.
    signIn: () => void supabase.auth.signOut(),
  };
  return (
    <Screen
      header={
        <Header>
          <Text variant="cap">{meta}</Text>
        </Header>
      }
      contentClassName="gap-5 pt-7"
      footer={state.actions.map((action, i) =>
        action ? (
          <Button
            key={action}
            label={t(`analysis.error.actions.${action}`)}
            icon={i === 0 && action === "retry" ? "retry" : undefined}
            variant={i === 0 ? "primary" : "quiet"}
            onPress={run[action]}
          />
        ) : null,
      )}
    >
      <Halo icon={state.icon} />
      <Text variant="display">{state.title}</Text>
      <View className="gap-2">
        {state.lines.map((line) => (
          <Text key={line} tone="ink2">
            {line}
          </Text>
        ))}
      </View>
    </Screen>
  );
}
