import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Keyboard, Text, View } from "react-native";

import type { Day } from "@/api/types";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { PlateRow } from "@/components/PlateRow";
import { ChoiceGroup } from "@/components/routine/ChoiceGroup";
import { Sheet } from "@/components/Sheet";
import { useProducts } from "@/hooks/useProducts";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";
import { useDraftState } from "@/lib/routineDraft";
import { DAYS } from "@/lib/days";
import type { Product } from "@/lib/products";
import { MOMENTS, addItem, baseOf, type Moment, type Scope, type Week } from "@/lib/routine";

// Must match the API's MAX_NAME.
const MAX_NAME = 120;

const WHERE: Record<string, string> = { morning: "au matin", evening: "au soir", both: "matin et soir" };

/** Monday-first index of today, for "Seulement le …" when opened from the everyday view. */
const today = () => DAYS[(new Date().getDay() + 6) % 7];

/** V2-Ajout-produit: presented as a transparent modal over the routine. */
export default function AddProduct() {
  // ?trial=1 (from the trial editor) adds to the trial's draft instead of the routine's;
  // ?name= (from a product's page) starts with that product.
  const params = useLocalSearchParams<{ moment?: Moment; day?: Day; trial?: string; name?: string }>();
  const fromDay = DAYS.find((d) => d.day === params.day);
  const other = fromDay ?? today();
  const routine = useRoutineWeek();
  const { trial, setTrial } = useDraftState();
  const target =
    params.trial && trial
      ? { week: trial.week, edit: (week: typeof trial.week) => setTrial({ ...trial, week }) }
      : routine;
  const [name, setName] = useState(params.name ?? "");
  const { groups } = useProducts();
  const [moments, setMoments] = useState<Moment[]>([params.moment === "evening" ? "evening" : "morning"]);
  const [scope, setScope] = useState<Scope>(fromDay?.day ?? "all");

  const where = WHERE[moments.length === 2 ? "both" : moments[0]];
  const label = name.trim();
  // Never build on a routine that has not loaded: saving it would erase the stored one.
  const ready = !!routine.versions.data && (!params.trial || !!trial) && !!label;

  const submit = () => {
    if (!ready) return;
    // Into the draft only: the routine shows the new tag, saved on "Enregistrer".
    target.edit(moments.reduce((w, m) => addItem(w, m, label, scope), target.week));
    // From a product's page, on to the routine: that is where the draft is saved.
    if (params.name) router.dismissTo("/routine");
    else router.back();
  };
  const query = label.toLocaleLowerCase("fr");
  // Those used nowhere first: they are the ones to reach for.
  const mine = groups
    ? [...groups.unused, ...groups.trialOnly, ...groups.routine]
        .filter((p) => p.name.toLocaleLowerCase("fr").includes(query))
        // ponytail: the first 4 matches, so the sheet fits a phone; typing narrows it.
        .slice(0, 4)
    : [];
  const exact = mine.some((p) => p.name === label);
  // Already at every chosen moment: adding would change nothing.
  const already = label ? stepAt(target.week, label, moments, scope) : null;
  const toggleMoment = (m: Moment) =>
    setMoments((current) =>
      current.includes(m) ? (current.length > 1 ? current.filter((x) => x !== m) : current) : MOMENTS.filter((x) => x === m || current.includes(x)),
    );

  return (
    <Sheet title={`Ajouter ${where}`} onClose={() => router.back()}>
      <Field
        icon="search"
        accessibilityLabel="Nom du produit"
        placeholder="Nom du produit"
        value={name}
        onChangeText={setName}
        maxLength={MAX_NAME}
        autoFocus
        returnKeyType="done"
        trailing={name ? <IconButton icon="close" label="Effacer" size={18} onPress={() => setName("")} /> : null}
      />
      {mine.length ? (
        <View className="-mt-1.5 gap-2">
          <Text className="font-sans-semibold text-[14px] leading-5 text-ink2">Tes produits</Text>
          <View className="overflow-hidden rounded-[18px] bg-bg">
            {mine.map((product) => {
              const at = stepAt(target.week, product.name, moments, scope);
              return (
                <PlateRow
                  key={product.name}
                  title={product.name}
                  caption={at ?? captionOf(product)}
                  trailing={
                    at ? (
                      <Icon name="check" size={20} className="text-ink3" />
                    ) : product.name === label ? (
                      <Icon name="check" size={20} className="text-accent" />
                    ) : (
                      <Icon name="plus" size={20} className="text-accent" />
                    )
                  }
                  onPress={at ? undefined : () => {
                    setName(product.name);
                    Keyboard.dismiss();
                  }}
                  accessibilityLabel={at ? `${product.name}, ${at}` : `Choisir ${product.name}, ${captionOf(product)}`}
                />
              );
            })}
          </View>
        </View>
      ) : null}
      {label && !exact ? (
        <View className="-mt-1.5 overflow-hidden rounded-[18px] bg-bg">
          <PlateRow
            title={`Ajouter « ${label} » tel quel`}
            caption="On cherchera le produit à la prochaine analyse"
            trailing={<Icon name="plus" size={20} className="text-accent" />}
            // Confirms the name only: the save stays on the button, after Quand and Quels jours.
            onPress={Keyboard.dismiss}
          />
        </View>
      ) : null}
      <ChoiceGroup
        label="Quand"
        choices={MOMENTS.map((m) => ({
          label: m === "morning" ? "Matin" : "Soir",
          icon: m === "morning" ? "sun" : "moon",
          selected: moments.includes(m),
          onPress: () => toggleMoment(m),
        }))}
      />
      <ChoiceGroup
        label="Quels jours"
        choices={[
          { label: "Chaque jour", selected: scope === "all", onPress: () => setScope("all") },
          { label: `Seulement le ${other.name}`, selected: scope !== "all", onPress: () => setScope(other.day) },
        ]}
      />
      <Button label={`Ajouter ${where}`} onPress={submit} disabled={!ready || !!already} />
    </Sheet>
  );
}

/** Where a product of mine is used, as its row says it. */
function captionOf(product: Product): string {
  const trial = product.uses.find((u) => u.trial);
  if (product.uses.some((u) => !u.trial)) return "Dans ta routine";
  return trial ? `Dans l’essai V${trial.version}` : "Hors routine";
}

/** "Déjà au soir, étape 2" when the product is already at every chosen moment. */
function stepAt(week: Week, name: string, moments: Moment[], scope: Scope): string | null {
  const found = moments.map((m) => {
    const items = scope === "all" ? baseOf(week, m) : week[scope][m];
    const index = items.filter((i) => i.active).findIndex((i) => i.name === name);
    return index < 0 ? null : `${m === "morning" ? "au matin" : "au soir"}, étape ${index + 1}`;
  });
  return found.every(Boolean) ? `Déjà ${found.join(" et ")}` : null;
}
