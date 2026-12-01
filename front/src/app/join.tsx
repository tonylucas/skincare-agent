import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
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

// Each icon names its feature's texts (auth.join.features.<icon>).
const FEATURES = ["skin", "sliders", "flask", "chat", "phone"] as const satisfies readonly IconName[];

const later = () => (router.canGoBack() ? router.back() : router.replace("/"));

/**
 * V5-B (+ C's e-mail field): shown instead of an analysis to a session without an account.
 * The e-mail is linked right here; link-account takes over at the confirmation step.
 */
export default function Join() {
  const { t } = useTranslation();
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

  return (
    <Screen
      header={<Header right={<IconButton icon="close" label={t("auth.join.close")} onPress={later} />} />}
      contentClassName="gap-4 pt-1 pb-4"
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
      <Text variant="title">{t("auth.join.title")}</Text>
      <View className="flex-row items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3">
        <View className="mt-px">
          <Icon name="check" size={18} className="text-accent" />
        </View>
        <Text variant="callout" className="flex-1">
          {t("auth.join.saved", { count })}
        </Text>
      </View>
      <Text variant="callout" tone="ink2" strong className="px-1">
        {t("auth.join.withAccount")}
      </Text>
      <Plate>
        {FEATURES.map((icon) => (
          <View key={icon} className="flex-row items-start gap-3.5 px-4 py-3.5">
            <View className="h-9 w-9 items-center justify-center rounded-full bg-accent-soft">
              <Icon name={icon} size={18} className="text-accent" />
            </View>
            <View className="flex-1 gap-0.5">
              <Text strong>{t(`auth.join.features.${icon}.title`)}</Text>
              <Text variant="callout" tone="ink2">
                {t(`auth.join.features.${icon}.detail`)}
              </Text>
            </View>
          </View>
        ))}
      </Plate>
      <FormLabel label={t("auth.join.emailLabel")}>
        <Field
          accessibilityLabel={t("auth.join.emailLabel")}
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
      <Fine>
        {t("auth.join.fine")}
      </Fine>
      <ErrorText error={birthDate.error ?? (link.error ? authErrorMessage(link.error) : null)} />
    </Screen>
  );
}
