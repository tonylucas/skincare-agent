import { useMutation } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";

import { Halo } from "@/components/Halo";
import { MIN_PASSWORD, authErrorMessage } from "@/components/auth/authText";
import { PasswordField } from "@/components/auth/PasswordField";
import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useCooldown } from "@/hooks/authCooldown";
import { maskEmail } from "@/lib/format";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

// Supabase refuses a new confirmation e-mail for 60 s after the last one.
const COOLDOWN = 60;

// The confirmation link comes back here, where the password step waits.
const redirectTo = () => Linking.createURL("/link-account");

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
  const [email, setEmail] = useState(initial);
  const link = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ email: email.trim() }, { emailRedirectTo: redirectTo() });
      if (error) throw error;
    },
    onSuccess: onSent,
  });

  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Retour" onPress={back} />
        </Header>
      }
      contentClassName="gap-[18px] pt-3"
      footer={
        <>
          <Button
            label="Recevoir le lien"
            disabled={!email.trim()}
            loading={link.isPending}
            onPress={() => link.mutate()}
          />
          <Button variant="quiet" label="J’ai déjà un compte" onPress={() => router.replace("/sign-in")} />
        </>
      }
    >
      <Text variant="display">Crée ton compte.</Text>
      <Text tone="ink2">
        Tes produits, ta routine et ton profil restent tels quels. Commence par ton e-mail : on t’envoie un lien pour le
        confirmer, puis tu choisis ton mot de passe.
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
          returnKeyType="go"
          onSubmitEditing={() => email.trim() && link.mutate()}
        />
      </FormLabel>
      <ErrorText error={link.error ? authErrorMessage(link.error) : null} />
    </Screen>
  );
}

function CheckInbox({ email, onEdit }: { email: string; onEdit: () => void }) {
  const [left, setLeft] = useCooldown(COOLDOWN);
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.resend({
        type: "email_change",
        email,
        options: { emailRedirectTo: redirectTo() },
      });
      if (error) throw error;
    },
    onSuccess: () => setLeft(COOLDOWN),
  });

  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Retour" onPress={back} />
        </Header>
      }
      contentClassName="gap-5 pt-11"
      footer={
        <>
          <Button
            variant="soft"
            label={left > 0 ? `Renvoyer le lien · ${left} s` : "Renvoyer le lien"}
            disabled={left > 0}
            loading={send.isPending}
            onPress={() => send.mutate()}
          />
          <Button variant="quiet" label="Modifier l’adresse" onPress={onEdit} />
        </>
      }
    >
      <Halo icon="mail" />
      <Text variant="display">Confirme ton adresse e-mail.</Text>
      <Text tone="ink2">
        On t’a envoyé un lien à <Text strong>{maskEmail(email)}</Text>. Ouvre-le sur cet appareil : tu reviendras ici
        choisir ton mot de passe.
      </Text>
      <Text variant="cap">Rien reçu ? Regarde dans les indésirables.</Text>
      {send.isSuccess ? <Text variant="cap">Nouveau lien envoyé.</Text> : null}
      <ErrorText error={send.error ? authErrorMessage(send.error) : null} />
    </Screen>
  );
}

function SetPassword() {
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
          label="Enregistrer mon mot de passe"
          disabled={password.length < MIN_PASSWORD}
          loading={save.isPending}
          onPress={() => save.mutate()}
        />
      }
    >
      <Text variant="display">Adresse confirmée.</Text>
      <Text tone="ink2">Choisis un mot de passe : c’est lui qui te reconnectera, ici ou ailleurs.</Text>
      <FormLabel label="Mot de passe" hint={`${MIN_PASSWORD} caractères minimum`}>
        <PasswordField
          accessibilityLabel="Mot de passe"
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
