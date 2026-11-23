import { useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useState } from "react";
import { Modal, Pressable, Text as NativeText, View } from "react-native";

import type { AnalysisJob } from "@/api/types";
import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { Fine } from "@/components/Fine";
import { FormLabel } from "@/components/FormLabel";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { ScoreStrip } from "@/components/ScoreStrip";
import { Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { Steps } from "@/components/Steps";
import { Text } from "@/components/Text";
import { useAbandonAnalysis, useResumeAnalysis, type ProductChoices } from "@/hooks/analysisRun";

// Must match the API's MAX_NAME.
const MAX_NAME = 120;

type Pending = AnalysisJob["pending_products"][number];
type Choice = { name: string; removed: boolean };

const WHY: Record<Pending["category"], string> = {
  ambigu: "Plusieurs produits portent ce nom.",
  introuvable: "On n’a pas trouvé ce produit.",
};

/** A choice the resume accepts: removed, or a full name other than the one typed. */
const settled = (product: Pending, choice: Choice) =>
  choice.removed || (!!choice.name.trim() && choice.name.trim() !== product.name);

/**
 * V2P-1 to 3: the research could not pin some products down, so the run waits before the
 * diagnosis. Each one gets its full name or is removed, then the same job resumes. Leaving
 * abandons it, credit spent: the research was paid for. A new name costs a web search, so
 * the API allows `renames_left` of them; past that, the only way on is without them.
 */
export function AnalysisPaused({ job, meta }: { job: AnalysisJob; meta: string }) {
  const navigation = useNavigation();
  const resume = useResumeAnalysis(job.id);
  const abandon = useAbandonAnalysis(job.id);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  // The navigation the person asked for, held until they confirm the abandon.
  const [leaving, setLeaving] = useState<Parameters<typeof navigation.dispatch>[0] | null>(null);
  const [abandoning, setAbandoning] = useState(false);
  usePreventRemove(!abandoning, ({ data }) => setLeaving(data.action));

  const pending = job.pending_products;
  const choiceOf = (name: string) => choices[name] ?? { name: "", removed: false };
  const choose = (name: string, change: Partial<Choice>) =>
    setChoices((all) => ({ ...all, [name]: { ...choiceOf(name), ...change } }));
  // Searched three times already: the products go, the analysis finishes without them.
  const removalOnly = job.renames_left === 0;
  const ready = removalOnly || pending.every((p) => settled(p, choiceOf(p.name)));
  const found = job.products_total - pending.length;

  const submit = () => {
    const products: ProductChoices = Object.fromEntries(
      pending.map((p) => {
        const choice = choiceOf(p.name);
        return [p.name, removalOnly || choice.removed ? null : choice.name.trim()];
      }),
    );
    resume.mutate(products);
  };
  const confirmAbandon = () => {
    setAbandoning(true);
    const action = leaving;
    abandon.mutate(undefined, { onSettled: () => action && navigation.dispatch(action) });
  };

  return (
    <Screen
      header={
        <Header>
          <BackLink label="Réduire" direction="down" onPress={() => navigation.goBack()} />
        </Header>
      }
      contentClassName="gap-6 pt-4"
      footer={
        <>
          <Fine className="justify-center" textClassName="text-center">
            Pas de crédit en plus. Si tu quittes cet écran, l’analyse est abandonnée.
          </Fine>
          <ErrorText error={resume.error} />
          <Button
            label={removalOnly ? "Finir l’analyse sans eux" : "Reprendre l’analyse"}
            onPress={submit}
            disabled={!ready}
            loading={resume.isPending}
          />
        </>
      }
    >
      {removalOnly ? (
        <View className="gap-3">
          <Text variant="cap">{meta}</Text>
          <Text variant="display">Toujours introuvables.</Text>
          <Text tone="ink2">
            On les a cherchés trois fois, sans résultat. L’analyse se termine sans eux : ils sont retirés de ta
            routine, tu pourras les rajouter avec le nom écrit sur le flacon et relancer une analyse.
          </Text>
        </View>
      ) : (
        <View className="gap-3">
          <Text variant="cap">{meta}</Text>
          <Text variant="display">Quelques produits à préciser.</Text>
          <Text tone="ink2">
            {job.renames_left === 1
              ? "Dernier essai : recopie le nom exact écrit sur le flacon, ou retire le produit."
              : "Écris leur nom complet : sans eux, l’analyse serait moins juste."}
          </Text>
        </View>
      )}
      <ScoreStrip value={10 / 3} variant="run" />
      <Steps
        steps={[
          {
            label: "Recherche des produits",
            caption: `${found} ${found > 1 ? "fiches" : "fiche"} sur ${job.products_total}, ${pending.length} à préciser`,
            state: "paused",
          },
          {
            label: job.kind === "review" ? "Comparaison avec ta routine actuelle" : "Comparaison avec tes symptômes",
            state: "todo",
          },
          { label: job.kind === "review" ? "Ce qu’il reste à changer" : "Ce qu’il faut changer", state: "todo" },
        ]}
      />
      {pending.map((product) => {
        const choice = choiceOf(product.name);
        if (removalOnly) {
          return (
            <View
              key={product.name}
              accessibilityLabel={`${product.name}, introuvable`}
              className="gap-0.5 rounded-[18px] bg-surface px-[18px] py-4"
            >
              <Text variant="head">« {product.name} »</Text>
              <Text variant="cap">{WHY[product.category]}</Text>
            </View>
          );
        }
        return choice.removed ? (
          <View
            key={product.name}
            accessibilityLabel={`${product.name}, retiré de ta routine`}
            className="flex-row items-center gap-3 rounded-[18px] border-[1.5px] border-line py-2.5 pl-[18px] pr-2"
          >
            <View className="flex-1 gap-0.5">
              <Text variant="callout" tone="ink2" strong className="line-through">
                « {product.name} »
              </Text>
              <Text variant="cap">Retiré de ta routine.</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Annuler le retrait de « ${product.name} »`}
              onPress={() => choose(product.name, { removed: false })}
              className="min-h-11 justify-center px-3 active:opacity-60"
            >
              <NativeText className="font-sans-semibold text-[16px] text-accent">Annuler</NativeText>
            </Pressable>
          </View>
        ) : (
          <View
            key={product.name}
            accessibilityLabel={`Produit à préciser : ${product.name}`}
            className={`rounded-[18px] bg-surface ${settled(product, choice) ? "border-[1.5px] border-high" : ""}`}
          >
            <View className="flex-row items-start gap-2 pl-[18px] pr-1.5 pt-4">
              <View className="flex-1 gap-0.5">
                <Text variant="head">« {product.name} »</Text>
                <Text variant="cap">{WHY[product.category]}</Text>
              </View>
              <IconButton
                icon="trash"
                label={`Retirer « ${product.name} » de ta routine`}
                size={20}
                onPress={() => choose(product.name, { removed: true })}
                className="-mt-2"
              />
            </View>
            <View className="px-[18px] pb-4 pt-2">
              <FormLabel label="Nom complet">
                <Field
                  accessibilityLabel={`Nom complet de ${product.name}`}
                  placeholder="Ex. : marque et nom du flacon"
                  value={choice.name}
                  onChangeText={(name) => choose(product.name, { name })}
                  maxLength={MAX_NAME}
                  autoCapitalize="none"
                  returnKeyType="done"
                />
              </FormLabel>
            </View>
          </View>
        );
      })}
      {leaving && !abandoning ? (
        <Modal transparent animationType="fade" onRequestClose={() => setLeaving(null)}>
          <Sheet title="Abandonner l’analyse ?" onClose={() => setLeaving(null)}>
            <Text tone="ink2">Le crédit utilisé ne sera pas rendu.</Text>
            <View className="gap-1.5">
              <Button label="Continuer à préciser" onPress={() => setLeaving(null)} />
              {/* Same destructive quiet button as the trial's QuitSheet. */}
              <Pressable
                accessibilityRole="button"
                onPress={confirmAbandon}
                className="min-h-11 w-full items-center justify-center px-5 active:opacity-70"
              >
                <NativeText className="font-sans-medium text-[16px] text-low">Abandonner</NativeText>
              </Pressable>
            </View>
          </Sheet>
        </Modal>
      ) : null}
    </Screen>
  );
}
