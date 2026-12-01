import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { Halo } from "@/components/Halo";
import { MIN_PASSWORD, authErrorMessage, linkRedirectTo } from "@/components/auth/authText";
import { PasswordField } from "@/components/auth/PasswordField";
import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { BirthDateFields } from "@/components/account/BirthDate";
import { useSetBirthDate } from "@/hooks/accountMutations";
import { useCooldown } from "@/hooks/authCooldown";
import { useProfile } from "@/hooks/useProfile";
import { EMPTY_BIRTH_DATE, birthDateIso } from "@/lib/birthDate";
import { useCaptcha } from "@/lib/captcha";
import { maskEmail } from "@/lib/format";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

// Supabase refuses a new confirmation e-mail for 60 s after the last one.
const COOLDOWN = 60;

const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

/**
 * Turns an anonymous session into an account, keeping its data (same user id). Supabase
 * only takes a password once the e-mail is confirmed, hence three steps read off the
 * session: the address, the inbox, then the password.
 */
export default function LinkAccount() {
  const { session } = useSession();
  const user = session?.user;
  const [editing, setEditing] = useState(false);
  if (!user?.is_anonymous) return <SetPassword />;
  if (user.new_email && !editing) return <CheckInbox email={user.new_email} onEdit={() => setEditing(true)} />;
  return <LinkEmail initial={user.new_email ?? ""} onSent={() => setEditing(false)} />;
}

function LinkEmail({ initial, onSent }: { initial: string; onSent: () => void }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(initial);
  const profile = useProfile();
  // Asked once, with the e-mail (already set when the address is edited after a first send).
  const askBirthDate = profile.data ? !profile.data.birth_date : false;
  const [born, setBorn] = useState(EMPTY_BIRTH_DATE);
  const birthDate = useSetBirthDate();
  const iso = birthDateIso(born);
  // The profile must be read: without it, the date would be skipped.
  const canSend = !!email.trim() && !!profile.data && !(askBirthDate && !iso);
  const link = useMutation({
    mutationFn: async () => {
      if (askBirthDate && iso) await birthDate.mutateAsync(iso);
      const { error } = await supabase.auth.updateUser({ email: email.trim() }, { emailRedirectTo: linkRedirectTo() });
      if (error) throw error;
    },
    onSuccess: onSent,
  });

  return (
    <Screen
      header={
        <Header back>
          <BackLink label={t("auth.back")} onPress={back} />
        </Header>
      }
      contentClassName="gap-[18px] pt-3"
      footer={
        <>
          <Button
            label={t("auth.receiveLink")}
            disabled={!canSend}
            loading={link.isPending}
            onPress={() => link.mutate()}
          />
          <Button variant="quiet" label={t("auth.alreadyHaveAccount")} onPress={() => router.replace("/sign-in")} />
        </>
      }
    >
      <Text variant="display">{t("auth.linkAccount.title")}</Text>
      <Text tone="ink2">
        {t("auth.linkAccount.intro")}
      </Text>
      <FormLabel label={t("auth.emailLabel")}>
        <Field
          accessibilityLabel={t("auth.emailLabel")}
          value={email}
          onChangeText={setEmail}
          placeholder={t("auth.emailPlaceholder")}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="go"
          onSubmitEditing={() => canSend && link.mutate()}
        />
      </FormLabel>
      {askBirthDate ? <BirthDateFields value={born} onChange={setBorn} /> : null}
      <ErrorText error={birthDate.error ?? (link.error ? authErrorMessage(link.error) : null)} />
    </Screen>
  );
}

function CheckInbox({ email, onEdit }: { email: string; onEdit: () => void }) {
  const { t } = useTranslation();
  const [left, setLeft] = useCooldown(COOLDOWN);
  const captcha = useCaptcha();
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.resend({
        type: "email_change",
        email,
        options: { emailRedirectTo: linkRedirectTo(), captchaToken: await captcha() },
      });
      if (error) throw error;
    },
    onSuccess: () => setLeft(COOLDOWN),
  });

  return (
    <Screen
      header={
        <Header back>
          <BackLink label={t("auth.back")} onPress={back} />
        </Header>
      }
      contentClassName="gap-5 pt-11"
      footer={
        <>
          <Button
            variant="soft"
            label={left > 0 ? t("auth.checkInbox.resendCountdown", { seconds: left }) : t("auth.checkInbox.resend")}
            disabled={left > 0}
            loading={send.isPending}
            onPress={() => send.mutate()}
          />
          <Button variant="quiet" label={t("auth.linkAccount.editAddress")} onPress={onEdit} />
        </>
      }
    >
      <Halo icon="mail" />
      <Text variant="display">{t("auth.checkInbox.title")}</Text>
      <Text tone="ink2">
        <Trans
          i18nKey="auth.linkAccount.sent"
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

function SetPassword() {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    },
    onSuccess: () => router.replace("/"),
  });

  return (
    <Screen
      header={<Header />}
      contentClassName="gap-[18px] pt-3"
      footer={
        <Button
          label={t("auth.setPassword.submit")}
          disabled={password.length < MIN_PASSWORD}
          loading={save.isPending}
          onPress={() => save.mutate()}
        />
      }
    >
      <Text variant="display">{t("auth.setPassword.title")}</Text>
      <Text tone="ink2">{t("auth.setPassword.intro")}</Text>
      <FormLabel label={t("auth.passwordLabel")} hint={t("auth.setPassword.hint", { min: MIN_PASSWORD })}>
        <PasswordField
          accessibilityLabel={t("auth.passwordLabel")}
          value={password}
          onChangeText={setPassword}
          autoComplete="new-password"
          textContentType="newPassword"
        />
      </FormLabel>
      <ErrorText error={save.error ? authErrorMessage(save.error) : null} />
    </Screen>
  );
}
