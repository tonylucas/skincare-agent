import { isAuthError } from "@supabase/supabase-js";
import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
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
  { label: "Confidentialité", href: "/privacy" },
  { label: "Mentions légales", href: "/legal" },
] as const;

export default function SignIn() {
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
            <BackLink label="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          </Header>
        ) : (
          <Header />
        )
      }
      contentClassName="gap-[18px] pt-3"
      footer={
        <>
          <Button
            label="Me connecter"
            disabled={!email.trim() || !password}
            loading={signIn.isPending}
            onPress={() => signIn.mutate()}
          />
          {anonymous ? (
            <Button variant="quiet" label="Créer un compte" onPress={() => router.replace("/link-account")} />
          ) : null}
          <View className="flex-row justify-center gap-4">
            {LEGAL_LINKS.map((link) => (
              <Pressable
                key={link.label}
                accessibilityRole="link"
                onPress={() => router.push(link.href)}
                className="min-h-11 justify-center active:opacity-60"
              >
                <NativeText className="font-sans-semibold text-[15px] text-accent">{link.label}</NativeText>
              </Pressable>
            ))}
          </View>
        </>
      }
    >
      <Text variant="display">Content de te revoir.</Text>
      <Text tone="ink2">Connecte-toi avec ton e-mail et ton mot de passe.</Text>
      {anonymous ? (
        <Text variant="cap">
          Les produits saisis sans compte s’ajoutent aux tiens. Ta routine et ton profil ne sont pas remplacés.
        </Text>
      ) : null}
      <FormLabel label="E-mail">
        <Field
          accessibilityLabel="E-mail"
          value={email}
          onChangeText={setEmail}
          placeholder="ton@adresse.fr"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
        />
      </FormLabel>
      <FormLabel label="Mot de passe">
        <PasswordField
          accessibilityLabel="Mot de passe"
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
