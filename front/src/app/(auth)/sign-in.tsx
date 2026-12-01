import { isAuthError } from "@supabase/supabase-js";
import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text as NativeText, View } from "react-native";

import { authErrorMessage } from "@/components/auth/authText";
import { PasswordField } from "@/components/auth/PasswordField";
import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { takeOver } from "@/hooks/takeOver";
import { useCaptcha } from "@/lib/captcha";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

const LEGAL_LINKS = [
  { labelKey: "legal.privacy.title", href: "/privacy" },
  { labelKey: "legal.legalNotice.title", href: "/legal" },
] as const;

export default function SignIn() {
  const { t } = useTranslation();
  const { session } = useSession();
  const anonymous = session?.user.is_anonymous;
  // Kept before the sign-in replaces it: its entries join the account (takeOver).
  const guest = anonymous ? session : null;
  const captcha = useCaptcha();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const signIn = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken: await captcha() },
      });
      if (error) throw error;
      if (guest) await takeOver(guest, data.user);
    },
    // Success needs nothing here: the root guard switches to the app once the session lands.
    onError: (error) => {
      if (isAuthError(error) && error.code === "email_not_confirmed") {
        router.push({
          pathname: "/confirm-email",
          params: { email: email.trim(), resend: "1" },
        });
      }
    },
  });

  return (
    <Screen
      header={
        anonymous ? (
          <Header back>
            <BackLink label={t("auth.back")} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          </Header>
        ) : (
          <Header />
        )
      }
      contentClassName="gap-[18px] pt-3"
      footer={
        <>
          <Button
            label={t("auth.signIn.submit")}
            disabled={!email.trim() || !password}
            loading={signIn.isPending}
            onPress={() => signIn.mutate()}
          />
          {anonymous ? (
            <Button variant="quiet" label={t("auth.signIn.createAccount")} onPress={() => router.replace("/link-account")} />
          ) : null}
          <View className="flex-row justify-center gap-4">
            {LEGAL_LINKS.map((link) => (
              <Pressable
                key={link.href}
                accessibilityRole="link"
                onPress={() => router.push(link.href)}
                className="min-h-11 justify-center active:opacity-60"
              >
                <NativeText className="font-sans-semibold text-[15px] text-accent">{t(link.labelKey)}</NativeText>
              </Pressable>
            ))}
          </View>
        </>
      }
    >
      <Text variant="display">{t("auth.signIn.title")}</Text>
      <Text tone="ink2">{t("auth.signIn.intro")}</Text>
      {anonymous ? (
        <Text variant="cap">
          {t("auth.signIn.guestMerge")}
        </Text>
      ) : null}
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
        />
      </FormLabel>
      <FormLabel label={t("auth.passwordLabel")}>
        <PasswordField
          accessibilityLabel={t("auth.passwordLabel")}
          value={password}
          onChangeText={setPassword}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => signIn.mutate()}
        />
      </FormLabel>
      <ErrorText error={signIn.error ? authErrorMessage(signIn.error) : null} />
    </Screen>
  );
}
