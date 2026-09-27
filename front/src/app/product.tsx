import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Pressable, Text as NativeText, View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Fine } from "@/components/Fine";
import { Header } from "@/components/Header";
import { Icon } from "@/components/Icon";
import { Plate } from "@/components/Plate";
import { UseStamp } from "@/components/products/UseStamp";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useDisownProduct, useProductInfo, useProducts } from "@/hooks/useProducts";
import { daysText, type Use } from "@/lib/products";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/products"));

/** V4-Produit: where a product sits, what the research found, what can be done with it. */
export default function ProductScreen() {
  const { name = "" } = useLocalSearchParams<{ name?: string }>();
  const { groups, keyOf } = useProducts();
  const info = useProductInfo(name, keyOf(name));
  const disown = useDisownProduct();
  const product = groups && [...groups.routine, ...groups.trialOnly, ...groups.unused].find((p) => p.name === name);
  const inUse = !!product?.uses.length;
  const trials = [...new Set(product?.uses.filter((u) => u.trial).map((u) => u.version))];
  const where = [
    ...(product?.uses.some((u) => !u.trial) ? ["ta routine"] : []),
    ...(trials.length === 1 ? [`l’essai V${trials[0]}`] : trials.length ? [`les essais ${trials.map((v) => `V${v}`).join(", ")}`] : []),
  ].join(" et ");

  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Mes produits" onPress={leave} />
        </Header>
      }
      contentClassName="gap-4 pt-1 pb-3"
      footer={
        product ? (
          <>
            <Button
              label="Ajouter à un moment"
              icon="plus"
              variant="soft"
              onPress={() => router.push({ pathname: "/add-product", params: { name } })}
            />
            <ErrorText error={disown.error} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retirer de mes produits"
              accessibilityState={{ disabled: inUse || disown.isPending }}
              disabled={inUse || disown.isPending}
              onPress={() => disown.mutate(name, { onSuccess: leave })}
              className="min-h-11 flex-row items-center justify-center gap-2 active:opacity-70"
            >
              <Icon name="trash" size={20} className={inUse ? "text-ink3" : "text-low"} />
              <NativeText className={`font-sans-medium text-[16px] ${inUse ? "text-ink3" : "text-low"}`}>
                Retirer de mes produits
              </NativeText>
            </Pressable>
            {inUse ? (
              <Fine textClassName="text-center" className="justify-center">
                {`Il est utilisé dans ${where} : retire-le d’abord de là.`}
              </Fine>
            ) : null}
          </>
        ) : null
      }
    >
      <Text variant="title">{name}</Text>
      {!groups ? (
        <ActivityIndicator accessibilityLabel="Chargement du produit" className="text-ink2" />
      ) : !product ? (
        <Text tone="ink2">Ce produit ne figure plus dans tes produits.</Text>
      ) : (
        <>
          <View className="shrink-0 gap-2.5">
            <Text variant="head">Où tu l’utilises</Text>
            {product.uses.length ? (
              <Plate>
                {product.uses
                  .filter((use) => !use.trial)
                  .map((use) => (
                    <UseRow key={use.moment} use={use} />
                  ))}
                {trials.map((version) => (
                  <TrialRow key={version} version={version} uses={product.uses.filter((u) => u.version === version)} />
                ))}
              </Plate>
            ) : (
              <Text variant="callout" tone="ink2">
                Dans aucune routine pour l’instant.
              </Text>
            )}
          </View>
          <View className="shrink-0 gap-2.5">
            <Text variant="head">Ce qu’on en sait</Text>
            {info.data?.key_ingredients?.length ? (
              <View className="flex-row flex-wrap gap-1.5">
                {info.data.key_ingredients.map((ingredient) => (
                  <View key={ingredient} className="min-h-8 justify-center rounded-2xl bg-sunken px-3">
                    <Text variant="callout" strong>
                      {ingredient}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Text variant="callout" tone="ink2">
              {info.data?.notes || (info.isPending ? "" : "On cherchera ce produit à la prochaine analyse.")}
            </Text>
          </View>
        </>
      )}
    </Screen>
  );
}

/** A trial holding the product: one row, its moments and steps in the caption. */
function TrialRow({ version, uses }: { version: number; uses: Use[] }) {
  const steps = uses.map((u) => `${u.moment === "morning" ? "matin" : "soir"} ${u.step ? `étape ${u.step}` : "désactivé"}`);
  return (
    <View className="min-h-14 flex-row items-center gap-3 px-4 py-2.5">
      <UseStamp use={uses[0]} />
      <View className="flex-1 gap-0.5">
        <Text strong>{`Essai V${version}`}</Text>
        <Text variant="cap">{steps.join(", ")}</Text>
      </View>
    </View>
  );
}

function UseRow({ use }: { use: Use }) {
  const moment = use.moment === "morning" ? "Matin" : "Soir";
  return (
    <View className="min-h-14 flex-row items-center gap-3 px-4 py-2.5">
      <UseStamp use={use} />
      <View className="flex-1 gap-0.5">
        <Text strong>{use.step ? `${moment}, étape ${use.step}` : `${moment}, désactivé`}</Text>
        <Text variant="cap">{`Ta routine, ${daysText(use.days)}`}</Text>
      </View>
    </View>
  );
}
