import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { AccountRow } from "@/components/account/AccountRow";
import { AccountSection } from "@/components/account/AccountSection";
import { DeleteSheet } from "@/components/account/DeleteSheet";
import { ProfileSheet } from "@/components/account/ProfileSheet";
import { AnalyticsChoice } from "@/components/account/AnalyticsChoice";
import { analysesLabel, creditsLabel, messagesLabel } from "@/components/account/quotaLabels";
import { LanguageChoice } from "@/components/account/LanguageChoice";
import { ThemeChoice } from "@/components/account/ThemeChoice";
import { BackLink } from "@/components/BackLink";
import { ErrorText } from "@/components/ErrorText";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { exportAccount } from "@/hooks/accountExport";
import { useAccountQuotas } from "@/hooks/accountQuotas";
import { useAnalyticsConsent } from "@/hooks/useAnalyticsConsent";
import { useProfile } from "@/hooks/useProfile";
import { formatBirthDate } from "@/lib/birthDate";
import { maskEmail } from "@/lib/format";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type OpenSheet = "profile" | "delete" | null;

export default function Account() {
  const { t } = useTranslation();
  const { session } = useSession();
  const context = useProfile();
  const anonymous = session?.user.is_anonymous;
  // Without an account nothing can be analysed: no quota to show.
  const quotas = useAccountQuotas(!anonymous);
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [exportError, setExportError] = useState<Error | null>(null);
  const analytics = useAnalyticsConsent().status;

  const profile = context.data?.profile ?? "";
  const born = context.data?.birth_date;
  const email = session?.user.email;

  const onExport = () => {
    setExportError(null);
    exportAccount().catch(() => setExportError(new Error(t("errors.exportFailed"))));
  };

  return (
    <Screen
      header={
        <Header back>
          <BackLink label={t("account.back")} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        </Header>
      }
      contentClassName="gap-[26px] pt-1 pb-8"
    >
      <Text variant="title">{t("account.title")}</Text>

      {anonymous ? null : (
        <>
          <AccountSection
            title={t("account.today.title")}
            footnote={t("account.today.footnote")}
          >
            <AccountRow label={t("account.today.analyses")} value={quotas.data ? analysesLabel(quotas.data.analyses) : "…"} />
            <AccountRow label={t("account.today.messages")} value={quotas.data ? messagesLabel(quotas.data.chat_messages) : "…"} />
            <AccountRow label={t("account.today.credits")} value={quotas.data ? creditsLabel(quotas.data) : "…"} />
          </AccountSection>
          <ErrorText error={quotas.error} />
        </>
      )}

      <AccountSection
        title={t("account.profile.sectionTitle")}
        footnote={t("account.profile.sectionFootnote")}
      >
        {/* One free-text field, not the mockup's four structured rows (âge, type, ville…). */}
        <AccountRow
          label={t("account.profile.row")}
          value={profile || t("account.profile.unspecified")}
          valueLines={1}
          onPress={context.data ? () => setSheet("profile") : undefined}
        />
      </AccountSection>

      {anonymous ? null : (
        <AccountSection title={t("account.birthDate.sectionTitle")}>
          <AccountRow label={t("account.birthDate.born")} value={born ? formatBirthDate(born) : "…"} />
        </AccountSection>
      )}

      <AccountSection title={t("account.language.title")}>
        <LanguageChoice />
      </AccountSection>

      <AccountSection title={t("account.theme.title")}>
        <ThemeChoice />
      </AccountSection>

      {analytics ? (
        <AccountSection title={t("analytics.account.title")} footnote={t("analytics.account.footnote")}>
          <AnalyticsChoice />
        </AccountSection>
      ) : null}

      <AccountSection title={t("account.data.title")}>
        <AccountRow label={t("account.data.export")} onPress={onExport} />
        <AccountRow label={t("legal.privacy.title")} onPress={() => router.push("/privacy")} />
        <AccountRow label={t("legal.legalNotice.title")} onPress={() => router.push("/legal")} />
      </AccountSection>
      <ErrorText error={exportError} />

      <AccountSection>
        {/* Signing out an anonymous session would lock its data away for good; with no account yet, nothing to delete. */}
        {anonymous ? (
          <AccountRow label={t("account.createAccount")} onPress={() => router.push("/link-account")} />
        ) : (
          <AccountRow label={t("account.signOut")} onPress={() => supabase.auth.signOut()} />
        )}
        {anonymous ? null : <AccountRow label={t("account.delete.row")} danger onPress={() => setSheet("delete")} />}
      </AccountSection>

      {email || anonymous ? (
        <Text variant="cap" className="text-center">
          {email ? t("account.signedInAs", { email: maskEmail(email) }) : t("account.anonymousNote")}
        </Text>
      ) : null}

      {sheet === "profile" && context.data ? (
        <ProfileSheet context={context.data} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "delete" ? <DeleteSheet onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}
