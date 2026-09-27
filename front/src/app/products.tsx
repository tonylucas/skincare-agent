import { router } from "expo-router";
import { useState } from "react";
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
  const { groups, error, refetch } = useProducts();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const match = (p: Product) => p.name.toLocaleLowerCase("fr").includes(query.trim().toLocaleLowerCase("fr"));

  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Ma routine" onPress={leave} />
        </Header>
      }
      contentClassName="gap-3.5 pt-0.5 pb-3"
      footer={<Button label="Ajouter un produit" icon="plus" onPress={() => setAdding(true)} />}
    >
      <View className="gap-0.5">
        <Text variant="title">Mes produits</Text>
        <Text variant="cap">Tout ce que tu as chez toi, dans ta routine ou pas.</Text>
      </View>
      <Field
        icon="search"
        accessibilityLabel="Chercher dans mes produits"
        placeholder="Chercher un produit"
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        trailing={query ? <IconButton icon="close" label="Effacer" size={18} onPress={() => setQuery("")} /> : null}
      />
      {error ? (
        <>
          <Note>{error.message}</Note>
          <Button label="Réessayer" variant="soft" onPress={() => void refetch()} />
        </>
      ) : !groups ? (
        <ActivityIndicator accessibilityLabel="Chargement de tes produits" className="pt-6 text-ink2" />
      ) : (
        <>
          <Group title="Dans ta routine" products={groups.routine.filter(match)} />
          <Group title="Seulement dans un essai" products={groups.trialOnly.filter(match)} detailed />
          <Group title="Hors routine" products={groups.unused.filter(match)} />
          {[groups.routine, groups.trialOnly, groups.unused].every((g) => !g.filter(match).length) ? (
            <Text tone="ink2" className="pt-2 text-center">
              {query.trim() ? "Aucun de tes produits ne porte ce nom." : "Tes produits apparaîtront ici dès ta première routine."}
            </Text>
          ) : null}
        </>
      )}
      {adding ? <OwnProductSheet onClose={() => setAdding(false)} /> : null}
    </Screen>
  );
}

function Group({ title, products, detailed }: { title: string; products: Product[]; detailed?: boolean }) {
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
          <ProductRow key={product.name} product={product} detailed={detailed} />
        ))}
      </Plate>
    </View>
  );
}
