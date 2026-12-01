import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, Text as NativeText, View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Fine } from "@/components/Fine";
import { Header } from "@/components/Header";
import { Icon } from "@/components/Icon";
import { Plate } from "@/components/Plate";
import { UseStamp, spokenUse } from "@/components/products/UseStamp";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useDisownProduct, useProductInfo, useProducts } from "@/hooks/useProducts";
import { daysText, type Use } from "@/lib/products";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/products"));

/** V4-Produit: where a product sits, what the research found, what can be done with it. */
export default function ProductScreen() {
  const { name = "" } = useLocalSearchParams<{ name?: string }>();
  const { t } = useTranslation();
  const { groups, keyOf } = useProducts();
  const info = useProductInfo(name, keyOf(name));
  const disown = useDisownProduct();
  const product = groups && [...groups.routine, ...groups.unused].find((p) => p.name === name);
  const inUse = !!product?.uses.length;

  return (
    <Screen
      header={
        <Header back>
          <BackLink label={t("products.title")} onPress={leave} />
        </Header>
      }
      contentClassName="gap-4 pt-1 pb-3"
      footer={
        product ? (
          <>
            <Button
              label={t("products.product.addToMoment")}
              icon="plus"
              variant="soft"
              onPress={() => router.push({ pathname: "/add-product", params: { name } })}
            />
            <ErrorText error={disown.error} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("products.product.disown")}
              accessibilityState={{ disabled: inUse || disown.isPending }}
              disabled={inUse || disown.isPending}
              onPress={() => disown.mutate(name, { onSuccess: leave })}
              className="min-h-11 flex-row items-center justify-center gap-2 active:opacity-70"
            >
              <Icon name="trash" size={20} className={inUse ? "text-ink3" : "text-low"} />
              <NativeText className={`font-sans-medium text-[16px] ${inUse ? "text-ink3" : "text-low"}`}>
                {t("products.product.disown")}
              </NativeText>
            </Pressable>
            {inUse ? (
              <Fine textClassName="text-center" className="justify-center">
                {t("products.product.inUse")}
              </Fine>
            ) : null}
          </>
        ) : null
      }
    >
      <Text variant="title">{name}</Text>
      {!groups ? (
        <ActivityIndicator accessibilityLabel={t("products.product.loading")} className="text-ink2" />
      ) : !product ? (
        <Text tone="ink2">{t("products.product.gone")}</Text>
      ) : (
        <>
          <View className="shrink-0 gap-2.5">
            <Text variant="head">{t("products.product.uses")}</Text>
            {product.uses.length ? (
              <Plate>
                {product.uses.map((use) => (
                  <UseRow key={use.moment} use={use} />
                ))}
              </Plate>
            ) : (
              <Text variant="callout" tone="ink2">
                {t("products.product.unused")}
              </Text>
            )}
          </View>
          <View className="shrink-0 gap-2.5">
            <Text variant="head">{t("products.product.info")}</Text>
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
              {info.data?.notes || (info.isPending ? "" : t("products.product.noInfo"))}
            </Text>
          </View>
        </>
      )}
    </Screen>
  );
}

function UseRow({ use }: { use: Use }) {
  const { t } = useTranslation();
  return (
    <View className="min-h-14 flex-row items-center gap-3 px-4 py-2.5">
      <UseStamp use={use} />
      <View className="flex-1 gap-0.5">
        <Text strong>{spokenUse(use)}</Text>
        <Text variant="cap">{t("products.use.days", { days: daysText(use.days) })}</Text>
      </View>
    </View>
  );
}
