import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Trans, useTranslation } from "react-i18next";
import { Linking, Platform } from "react-native";

import { Halo } from "@/components/Halo";
import { authErrorMessage, emailRedirectTo } from "@/components/auth/authText";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useCooldown } from "@/hooks/authCooldown";
import { useCaptcha } from "@/lib/captcha";
import { maskEmail } from "@/lib/format";
import { supabase } from "@/lib/supabase";

// Supabase refuses a new confirmation e-mail for 60 s after the last one.
const COOLDOWN = 60;

export default function ConfirmEmail() {
  const { t } = useTranslation();
  // `resend` comes from sign-in: no e-mail was just sent, so no need to wait.
  const { email = "", resend } = useLocalSearchParams<{
    email?: string;
    resend?: string;
  }>();
  const [left, setLeft] = useCooldown(resend ? 0 : COOLDOWN);
  const captcha = useCaptcha();

  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: emailRedirectTo(), captchaToken: await captcha() },
      });
      if (error) throw error;
    },
    onSuccess: () => setLeft(COOLDOWN),
  });

  return (
    <Screen
      header={<Header />}
      contentClassName="gap-5 pt-11"
      footer={
        <>
          {/* Only iOS has a scheme that opens the mail app itself (message:). Elsewhere the
              primary action is signing in once the link has been opened on another device. */}
          {Platform.OS === "ios" ? (
            <Button label={t("auth.confirmEmail.openMail")} onPress={() => Linking.openURL("message:")} />
          ) : (
            <Button label={t("auth.confirmEmail.confirmedSignIn")} onPress={() => router.replace("/sign-in")} />
          )}
          <Button
            variant="soft"
            label={left > 0 ? t("auth.checkInbox.resendCountdown", { seconds: left }) : t("auth.checkInbox.resend")}
            disabled={left > 0 || !email}
            loading={send.isPending}
            onPress={() => send.mutate()}
          />
        </>
      }
    >
      <Halo icon="mail" />
      <Text variant="display">{t("auth.checkInbox.title")}</Text>
      <Text tone="ink2">
        <Trans
          i18nKey="auth.confirmEmail.sent"
          values={{ email: maskEmail(email) }}
          components={{ strong: <Text strong /> }}
        />
      </Text>
      <Text variant="cap">{t("auth.checkInbox.nothingReceived")}</Text>
      {send.isSuccess ? <Text variant="cap">{t("auth.checkInbox.newLinkSent")}</Text> : null}
      <ErrorText error={send.error ? authErrorMessage(send.error) : null} />
    </Screen>
  );
}
