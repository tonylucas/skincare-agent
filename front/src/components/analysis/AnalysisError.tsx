import { router } from "expo-router";
import { View } from "react-native";

import { ApiError } from "@/api/errors";
import { BirthDateForm } from "@/components/account/BirthDate";
import { Button } from "@/components/Button";
import { Halo } from "@/components/Halo";
import { Header } from "@/components/Header";
import type { IconName } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useAccountQuotas } from "@/hooks/accountQuotas";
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
        title: "Tu es hors ligne.",
        lines: [error.message, "Analyses et chat reprennent avec le réseau."],
        actions: ["retry", "home"],
      };
    case 401:
      return { icon: "info", title: "Ta session a expiré.", lines: [error.message], actions: ["signIn"] };
    case 429:
      if (code === "rate_limited")
        return { icon: "info", title: "Trop de requêtes d’un coup.", lines: [error.message], actions: ["retry", "home"] };
      return {
        icon: "history",
        title: limit ? `Tu as utilisé tes ${limit} analyses du jour.` : "Tu as utilisé tes analyses du jour.",
        lines: ["La prochaine sera possible demain, dès minuit."],
        actions: ["home", "chat"],
      };
    case 503:
      return code === "service_busy"
        ? {
            icon: "info",
            title: "Le service gratuit est très demandé aujourd’hui.",
            lines: ["Ce n’est pas lié à ton usage : tes analyses restantes sont intactes."],
            actions: ["retryNow", "home"],
          }
        : {
            icon: "info",
            title: "Les analyses et le chat sont en pause.",
            lines: [
              "Ta routine reste consultable et modifiable. Tout reprendra sans que tu aies à refaire quoi que ce soit.",
            ],
            actions: ["home"],
          };
    case 422:
      // Under 18 by the birth date or the profile (docs/GUARDRAILS.md): retrying changes nothing.
      if (code === "minor")
        return { icon: "info", title: "Réservé aux 18 ans et plus.", lines: [error.message], actions: ["home"] };
      return { icon: "info", title: "Pas encore possible.", lines: [error.message], actions: ["home"] };
    default:
      return { icon: "retry", title: "L’analyse n’a pas abouti.", lines: [error.message], actions: ["retry", "home"] };
  }
}

const LABELS: Record<Action, string> = {
  retry: "Relancer l’analyse",
  retryNow: "Réessayer maintenant",
  home: "Revenir à l’accueil",
  chat: "Poser plutôt une question",
  signIn: "Se reconnecter",
};

type AnalysisErrorProps = { error: Error; meta: string; onRetry: () => void };

/** A failed POST /analyses, by HTTP status (Etat-analyse-echouee, quota, suspendu, hors ligne). */
export function AnalysisError({ error, meta, onRetry }: AnalysisErrorProps) {
  const quotas = useAccountQuotas();
  const state = stateFor(error, quotas.data?.analyses.limit);
  // An account opened before the date was asked: asked once here, then the launch goes on.
  if (error instanceof ApiError && error.code === "birth_date_required") {
    return (
      <Screen
        header={
          <Header>
            <Text variant="cap">{meta}</Text>
          </Header>
        }
        contentClassName="gap-5 pt-7"
      >
        <Text variant="display">Ta date de naissance, d’abord.</Text>
        <Text tone="ink2">
          On te la demande une fois : l’analyse et le chat sont réservés aux personnes majeures.
        </Text>
        <BirthDateForm onSaved={onRetry} />
      </Screen>
    );
  }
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
            label={LABELS[action]}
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
