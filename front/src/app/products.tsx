import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { Plate } from "@/components/Plate";
import { OwnProductSheet } from "@/components/products/OwnProductSheet";
import { ProductRow } from "@/components/products/ProductRow";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useProducts } from "@/hooks/useProducts";
import type { Product } from "@/lib/products";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/routine"));

/** V4-Mes-produits: every product, grouped by where it is used. */
export default function Products() {
  const { t, i18n } = useTranslation();
  const { groups, error, refetch } = useProducts();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const match = (p: Product) => p.name.toLocaleLowerCase(i18n.language).includes(query.trim().toLocaleLowerCase(i18n.language));

  return (
    <Screen
      header={
        <Header back>
          <BackLink label={t("routine.title")} onPress={leave} />
        </Header>
      }
      contentClassName="gap-3.5 pt-0.5 pb-3"
      footer={<Button label={t("routine.editor.add")} icon="plus" onPress={() => setAdding(true)} />}
    >
      <View className="gap-0.5">
        <Text variant="title">{t("products.title")}</Text>
        <Text variant="cap">{t("products.list.caption")}</Text>
      </View>
      <Field
        icon="search"
        accessibilityLabel={t("products.list.searchLabel")}
        placeholder={t("products.list.searchPlaceholder")}
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        trailing={query ? <IconButton icon="close" label={t("products.add.clear")} size={18} onPress={() => setQuery("")} /> : null}
      />
      {error ? (
        <>
          <Note>{error.message}</Note>
          <Button label={t("common.retry")} variant="soft" onPress={() => void refetch()} />
        </>
      ) : !groups ? (
        <ActivityIndicator accessibilityLabel={t("products.list.loading")} className="pt-6 text-ink2" />
      ) : (
        <>
          <Group title={t("products.inRoutine")} products={groups.routine.filter(match)} />
          <Group title={t("products.outOfRoutine")} products={groups.unused.filter(match)} />
          {[groups.routine, groups.unused].every((g) => !g.filter(match).length) ? (
            <Text tone="ink2" className="pt-2 text-center">
              {query.trim() ? t("products.list.noMatch") : t("products.list.empty")}
            </Text>
          ) : null}
        </>
      )}
      {adding ? <OwnProductSheet onClose={() => setAdding(false)} /> : null}
    </Screen>
  );
}

function Group({ title, products }: { title: string; products: Product[] }) {
  if (!products.length) return null;
  return (
    <View className="shrink-0 gap-2">
      <View className="flex-row items-baseline justify-between px-1" accessibilityRole="header">
        <Text variant="callout" strong tone="ink2">
          {title}
        </Text>
        <Text variant="cap" className="tabular-nums">
          {products.length}
        </Text>
      </View>
      <Plate>
        {products.map((product) => (
          <ProductRow key={product.name} product={product} />
        ))}
      </Plate>
    </View>
  );
}
