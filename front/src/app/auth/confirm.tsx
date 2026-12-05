import { AuthClient, type Session } from "@supabase/supabase-js";
import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { Halo } from "@/components/Halo";
import { authErrorMessage } from "@/components/auth/authText";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { env } from "@/lib/env";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

const TYPES = ["email", "email_change"] as const;
type ConfirmType = (typeof TYPES)[number];

/** Checks the e-mail's one-time token apart from the app's session: nothing switches before
 * the person has seen which account the link belongs to. */
async function verifiedSession(tokenHash: string, type: ConfirmType): Promise<Session> {
  const verifier = new AuthClient({
    url: `${env.supabaseUrl}/auth/v1`,
    headers: { apikey: env.supabaseKey },
    storageKey: "sb-confirm-link",
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  });
  const { data, error } = await verifier.verifyOtp({ token_hash: tokenHash, type });
  if (error) throw error;
  if (!data.session) throw new Error("verifyOtp returned no session");
  return data.session;
}

/**
 * Where the confirmation e-mails lead ({{ .SiteURL }}/auth/confirm?token_hash=…&type=…). The
 * token is spent on a press, never on load: a mail scanner opening the link spends nothing.
 * Works in any browser, the one that asked or another: receiving the e-mail is the proof.
 */
export default function ConfirmLink() {
  const { t } = useTranslation();
  const { token_hash: tokenHash, type } = useLocalSearchParams<{ token_hash?: string; type?: string }>();
  const { session } = useSession();
  const linkType = TYPES.find((known) => known === type);
  // Another account's session, held until the person agrees to switch.
  const [pending, setPending] = useState<Session | null>(null);

  const signIn = useMutation({
    mutationFn: async (verified: Session) => {
      // The guest's entries are not taken over (unlike sign-in): the link may be someone
      // else's, and what was typed here must not land in their account.
      const { error } = await supabase.auth.setSession(verified);
      if (error) throw error;
    },
    onSuccess: () => router.replace(linkType === "email_change" ? "/link-account" : "/"),
  });
  const verify = useMutation({
    mutationFn: () => verifiedSession(tokenHash!, linkType!),
    onSuccess: (verified) => {
      if (session && session.user.id !== verified.user.id) setPending(verified);
      else signIn.mutate(verified);
    },
  });
  const requestNewLink = () => router.replace(linkType === "email" ? "/sign-in" : "/link-account");

  if (!tokenHash || !linkType) {
    return (
      <Screen header={<Header />} contentClassName="gap-5 pt-11" footer={<Button label={t("auth.confirmLink.requestNew")} onPress={requestNewLink} />}>
        <Halo icon="mail" />
        <Text variant="display">{t("auth.confirmLink.title")}</Text>
        <ErrorText error={t("auth.confirmLink.incomplete")} />
      </Screen>
    );
  }

  if (pending) {
    return (
      <Screen
        header={<Header />}
        contentClassName="gap-5 pt-11"
        footer={
          <>
            <Button label={t("auth.confirmLink.switch")} loading={signIn.isPending} onPress={() => signIn.mutate(pending)} />
            <Button variant="quiet" label={t("auth.confirmLink.stay")} onPress={() => router.replace("/")} />
          </>
        }
      >
        <Halo icon="mail" />
        <Text variant="display">{t("auth.confirmLink.switchTitle")}</Text>
        <Text tone="ink2">
          <Trans
            i18nKey="auth.confirmLink.switchIntro"
            values={{ email: pending.user.email }}
            components={{ strong: <Text strong /> }}
          />
        </Text>
        <ErrorText error={signIn.error ? authErrorMessage(signIn.error) : null} />
      </Screen>
    );
  }

  const failed = verify.error ?? signIn.error;
  return (
    <Screen
      header={<Header />}
      contentClassName="gap-5 pt-11"
      footer={
        failed ? (
          <Button label={t("auth.confirmLink.requestNew")} onPress={requestNewLink} />
        ) : (
          <Button
            label={t("auth.confirmLink.submit")}
            loading={verify.isPending || signIn.isPending}
            onPress={() => verify.mutate()}
          />
        )
      }
    >
      <Halo icon="mail" />
      <Text variant="display">{t("auth.confirmLink.title")}</Text>
      <Text tone="ink2">{t("auth.confirmLink.intro")}</Text>
      <ErrorText error={failed ? authErrorMessage(failed) : null} />
    </Screen>
  );
}
