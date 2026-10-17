import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AccountRow } from "@/components/account/AccountRow";
import { AccountSection } from "@/components/account/AccountSection";
import { BirthDateForm } from "@/components/account/BirthDate";
import { DeleteSheet } from "@/components/account/DeleteSheet";
import { ProfileSheet } from "@/components/account/ProfileSheet";
import { analysesLabel, creditsLabel, messagesLabel } from "@/components/account/quotaLabels";
import { ThemeChoice } from "@/components/account/ThemeChoice";
import { CONTACT } from "@/components/account/legalTexts";
import { BackLink } from "@/components/BackLink";
import { ErrorText } from "@/components/ErrorText";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { exportAccount } from "@/hooks/accountExport";
import { useAccountQuotas } from "@/hooks/accountQuotas";
import { useProfile } from "@/hooks/useProfile";
import { useRoutineVersions } from "@/hooks/useRoutineVersions";
import { formatBirthDate } from "@/lib/birthDate";
import { currentOf } from "@/lib/versions";
import { maskEmail } from "@/lib/format";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type OpenSheet = "profile" | "delete" | null;

export default function Account() {
  const { session } = useSession();
  const context = useProfile();
  const versions = useRoutineVersions();
  const anonymous = session?.user.is_anonymous;
  // Without an account nothing can be analysed: no quota to show.
  const quotas = useAccountQuotas(!anonymous);
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [exportError, setExportError] = useState<Error | null>(null);

  const latest = currentOf(versions.data ?? []);
  const profile = context.data?.profile ?? "";
  const born = context.data?.birth_date;
  const email = session?.user.email;

  const onExport = () => {
    setExportError(null);
    exportAccount().catch(() => setExportError(new Error("L’export a échoué. Réessaie.")));
  };

  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Ma peau" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        </Header>
      }
      contentClassName="gap-[26px] pt-1 pb-8"
    >
      <Text variant="title">Compte</Text>

      {anonymous ? null : (
        <>
          <AccountSection
            title="Aujourd’hui"
            footnote="Remis à zéro chaque jour à minuit. Les crédits offerts servent une fois le quota atteint."
          >
            <AccountRow label="Analyses" value={quotas.data ? analysesLabel(quotas.data.analyses) : "…"} />
            <AccountRow label="Messages" value={quotas.data ? messagesLabel(quotas.data.chat_messages) : "…"} />
            <AccountRow label="Crédits offerts" value={quotas.data ? creditsLabel(quotas.data) : "…"} />
          </AccountSection>
          <ErrorText error={quotas.error} />
        </>
      )}

      <AccountSection
        title="Profil de peau · facultatif"
        footnote="Chaque réponse affine les conseils. Jamais de nom ni de coordonnées."
      >
        {/* One free-text field, not the mockup's four structured rows (âge, type, ville…). */}
        <AccountRow
          label="Mon profil"
          value={profile || "Non précisé"}
          valueLines={1}
          onPress={context.data ? () => setSheet("profile") : undefined}
        />
      </AccountSection>

      {anonymous ? null : (
        <AccountSection
          title="Date de naissance"
          footnote={`Déclarée une fois, elle ne se modifie plus. Une erreur ? Écris à ${CONTACT}.`}
        >
          {/* An account opened before the date was asked at sign-up declares it here, once. */}
          {born || !context.data ? (
            <AccountRow label="Née ou né le" value={born ? formatBirthDate(born) : "…"} />
          ) : (
            <View className="px-4 py-3.5">
              <BirthDateForm />
            </View>
          )}
        </AccountSection>
      )}

      <AccountSection title="Apparence">
        <ThemeChoice />
      </AccountSection>

      <AccountSection title="Routine">
        <AccountRow
          label="Toutes tes versions"
          value={latest ? `V${latest.version}` : "Aucune"}
          onPress={latest ? () => router.navigate({ pathname: "/routine", params: { history: "1" } }) : undefined}
        />
      </AccountSection>

      <AccountSection title="Mes données">
        <AccountRow label="Exporter mes données" onPress={onExport} />
        <AccountRow label="Confidentialité" onPress={() => router.push("/privacy")} />
        <AccountRow label="Mentions légales" onPress={() => router.push("/legal")} />
      </AccountSection>
      <ErrorText error={exportError} />

      <AccountSection>
        {/* Signing out an anonymous session would lock its data away for good; with no account yet, nothing to delete. */}
        {anonymous ? (
          <AccountRow label="Créer mon compte" onPress={() => router.push("/link-account")} />
        ) : (
          <AccountRow label="Se déconnecter" onPress={() => supabase.auth.signOut()} />
        )}
        {anonymous ? null : <AccountRow label="Supprimer mon compte" danger onPress={() => setSheet("delete")} />}
      </AccountSection>

      {email || anonymous ? (
        <Text variant="cap" className="text-center">
          {email ? `Connexion : ${maskEmail(email)}` : "Sans compte : tes données ne s’ouvrent que depuis cet appareil."}
        </Text>
      ) : null}

      {sheet === "profile" && context.data ? (
        <ProfileSheet context={context.data} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "delete" ? <DeleteSheet onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}
