import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Linking, Platform } from "react-native";

import { Halo } from "@/components/Halo";
import { authErrorMessage, emailRedirectTo } from "@/components/auth/authText";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useCooldown } from "@/hooks/authCooldown";
import { maskEmail } from "@/lib/format";
import { supabase } from "@/lib/supabase";

// Supabase refuses a new confirmation e-mail for 60 s after the last one.
const COOLDOWN = 60;

export default function ConfirmEmail() {
  // `resend` comes from sign-in: no e-mail was just sent, so no need to wait.
  const { email = "", resend } = useLocalSearchParams<{
    email?: string;
    resend?: string;
  }>();
  const [left, setLeft] = useCooldown(resend ? 0 : COOLDOWN);

  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: emailRedirectTo() },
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
            <Button label="Ouvrir ma messagerie" onPress={() => Linking.openURL("message:")} />
          ) : (
            <Button label="J’ai confirmé, me connecter" onPress={() => router.replace("/sign-in")} />
          )}
          <Button
            variant="soft"
            label={left > 0 ? `Renvoyer le lien · ${left} s` : "Renvoyer le lien"}
            disabled={left > 0 || !email}
            loading={send.isPending}
            onPress={() => send.mutate()}
          />
          <Button
            variant="quiet"
            label="Modifier l’adresse"
            onPress={() => router.replace({ pathname: "/sign-up", params: { email } })}
          />
        </>
      }
    >
      <Halo icon="mail" />
      <Text variant="display">Confirme ton adresse e-mail.</Text>
      <Text tone="ink2">
        On t’a envoyé un lien à <Text strong>{maskEmail(email)}</Text>. Ouvre-le sur cet appareil : tu reviendras
        directement ici.
      </Text>
      <Text variant="cap">Rien reçu ? Regarde dans les indésirables.</Text>
      {send.isSuccess ? <Text variant="cap">Nouveau lien envoyé.</Text> : null}
      <ErrorText error={send.error ? authErrorMessage(send.error) : null} />
    </Screen>
  );
}
