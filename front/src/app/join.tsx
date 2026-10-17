import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { authErrorMessage, linkRedirectTo } from "@/components/auth/authText";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { Fine } from "@/components/Fine";
import { FormLabel } from "@/components/FormLabel";
import { Header } from "@/components/Header";
import { Icon, type IconName } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Plate } from "@/components/Plate";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { BirthDateFields } from "@/components/account/BirthDate";
import { useSetBirthDate } from "@/hooks/accountMutations";
import { useOwnedProducts } from "@/hooks/useProducts";
import { useProfile } from "@/hooks/useProfile";
import { EMPTY_BIRTH_DATE, birthDateIso } from "@/lib/birthDate";
import { supabase } from "@/lib/supabase";

const FEATURES: { icon: IconName; title: string; detail: string }[] = [
  { icon: "skin", title: "L’analyse de tes symptômes", detail: "Les causes possibles dans ta routine, par priorité." },
  { icon: "sliders", title: "Des ajustements concrets", detail: "Quel produit retirer, déplacer ou espacer." },
  { icon: "flask", title: "Essayer un changement", detail: "Chaque essai est comparé à ta routine actuelle." },
  { icon: "chat", title: "Tes questions", detail: "Le chat répond à partir de ton analyse." },
  { icon: "phone", title: "Sur tous tes appareils", detail: "Sans compte, tout reste sur ce téléphone." },
];

const later = () => (router.canGoBack() ? router.back() : router.replace("/"));

/**
 * V5-B (+ C's e-mail field): shown instead of an analysis to a session without an account.
 * The e-mail is linked right here; link-account takes over at the confirmation step.
 */
export default function Join() {
  const owned = useOwnedProducts();
  const [email, setEmail] = useState("");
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
    onSuccess: () => router.replace("/link-account"),
  });

  const count = owned.data?.length ?? 0;
  const products = count > 1 ? `Tes ${count} produits, ta routine` : count === 1 ? "Ton produit, ta routine" : "Ta routine";

  return (
    <Screen
      header={<Header right={<IconButton icon="close" label="Fermer, plus tard" onPress={later} />} />}
      contentClassName="gap-4 pt-1 pb-4"
      footer={
        <>
          <Button
            label="Recevoir le lien"
            disabled={!canSend}
            loading={link.isPending}
            onPress={() => link.mutate()}
          />
          <Button variant="quiet" label="J’ai déjà un compte" onPress={() => router.replace("/sign-in")} />
        </>
      }
    >
      <Text variant="title">Crée ton compte pour lancer l’analyse</Text>
      <View className="flex-row items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3">
        <View className="mt-px">
          <Icon name="check" size={18} className="text-accent" />
        </View>
        <Text variant="callout" className="flex-1">
          {products} et ton profil sont enregistrés. Ils passent dans ton compte.
        </Text>
      </View>
      <Text variant="callout" tone="ink2" strong className="px-1">
        Avec un compte
      </Text>
      <Plate>
        {FEATURES.map((f) => (
          <View key={f.icon} className="flex-row items-start gap-3.5 px-4 py-3.5">
            <View className="h-9 w-9 items-center justify-center rounded-full bg-accent-soft">
              <Icon name={f.icon} size={18} className="text-accent" />
            </View>
            <View className="flex-1 gap-0.5">
              <Text strong>{f.title}</Text>
              <Text variant="callout" tone="ink2">
                {f.detail}
              </Text>
            </View>
          </View>
        ))}
      </Plate>
      <FormLabel label="Ton e-mail">
        <Field
          accessibilityLabel="Ton e-mail"
          value={email}
          onChangeText={setEmail}
          placeholder="ton@adresse.fr"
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
      <Fine>
        On t’envoie un lien pour confirmer l’adresse, puis tu choisis ton mot de passe. Gratuit, sans nom ni téléphone.
      </Fine>
      <ErrorText error={birthDate.error ?? (link.error ? authErrorMessage(link.error) : null)} />
    </Screen>
  );
}
