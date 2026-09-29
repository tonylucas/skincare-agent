import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { MIN_PASSWORD, authErrorMessage, emailRedirectTo } from "@/components/auth/authText";
import { ConsentCheckbox } from "@/components/auth/ConsentCheckbox";
import { PasswordField } from "@/components/auth/PasswordField";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { TextLink } from "@/components/TextLink";
import { supabase } from "@/lib/supabase";

export default function SignUp() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? "");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);

  // The same consent as an account: the profile holds health data from the first screen.
  const tryOut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.signInAnonymously({
        options: { data: { health_data_consent_at: new Date().toISOString() } },
      });
      if (error) throw error;
    },
  });

  const signUp = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          // Only sent once the box is ticked: the account carries the date of the consent.
          data: { health_data_consent_at: new Date().toISOString() },
          emailRedirectTo: emailRedirectTo(),
        },
      });
      if (error) throw error;
      return data;
    },
    // With a session the root guard switches to the app on its own.
    onSuccess: (data) => {
      if (!data.session)
        router.replace({
          pathname: "/confirm-email",
          params: { email: email.trim() },
        });
    },
  });

  return (
    <Screen
      header={<Header />}
      contentClassName="gap-[18px] pt-3"
      footer={
        <>
          <Button
            label="Créer mon compte"
            disabled={!consent || password.length < MIN_PASSWORD}
            loading={signUp.isPending}
            onPress={() => signUp.mutate()}
          />
          {consent ? null : (
            <Text variant="cap" className="text-center">
              Coche la case pour continuer.
            </Text>
          )}
          <Button
            variant="soft"
            label="Essayer sans compte"
            disabled={!consent}
            loading={tryOut.isPending}
            onPress={() => tryOut.mutate()}
          />
          <Button variant="quiet" label="J’ai déjà un compte" onPress={() => router.replace("/sign-in")} />
        </>
      }
    >
      <Text variant="display">Crée ton compte.</Text>
      <Text tone="ink2">Un e-mail et un mot de passe suffisent. Pas de nom, pas de téléphone.</Text>
      <Text variant="cap">
        Ou essaie sans compte : tu saisis tes produits et ton profil, et tu crées ton compte au moment de l’analyse.
      </Text>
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
      <FormLabel label="Mot de passe" hint={`${MIN_PASSWORD} caractères minimum`}>
        <PasswordField
          accessibilityLabel="Mot de passe"
          value={password}
          onChangeText={setPassword}
          autoComplete="new-password"
          textContentType="newPassword"
        />
      </FormLabel>
      <ConsentCheckbox checked={consent} onChange={setConsent} />
      <ErrorText error={signUp.error || tryOut.error ? authErrorMessage(signUp.error ?? tryOut.error) : null} />
      <TextLink label="Comment tes données sont traitées" small onPress={() => router.push("/privacy")} />
    </Screen>
  );
}
