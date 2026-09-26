import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Keyboard, View } from "react-native";

import type { Day } from "@/api/types";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { PlateRow } from "@/components/PlateRow";
import { ChoiceGroup } from "@/components/routine/ChoiceGroup";
import { Sheet } from "@/components/Sheet";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";
import { DAYS } from "@/lib/days";
import { MOMENTS, addItem, type Moment, type Scope } from "@/lib/routine";

// Must match the API's MAX_NAME.
const MAX_NAME = 120;

const WHERE: Record<string, string> = { morning: "au matin", evening: "au soir", both: "matin et soir" };

/** Monday-first index of today, for "Seulement le …" when opened from the everyday view. */
const today = () => DAYS[(new Date().getDay() + 6) % 7];

/** V2-Ajout-produit: presented as a transparent modal over the routine. */
export default function AddProduct() {
  const params = useLocalSearchParams<{ moment?: Moment; day?: Day }>();
  const fromDay = DAYS.find((d) => d.day === params.day);
  const other = fromDay ?? today();
  const { store, week, save, error, reset } = useRoutineWeek();
  const [name, setName] = useState("");
  const [moments, setMoments] = useState<Moment[]>([params.moment === "evening" ? "evening" : "morning"]);
  const [scope, setScope] = useState<Scope>(fromDay?.day ?? "all");

  const where = WHERE[moments.length === 2 ? "both" : moments[0]];
  const label = name.trim();
  // Never save over a routine that has not loaded: it would erase it.
  const ready = !!store.data && !!label;

  const submit = () => {
    if (!ready) return;
    reset();
    const next = moments.reduce((w, m) => addItem(w, m, label, scope), week);
    // Back to the routine, which shows the new tag.
    save(next, { onSuccess: () => router.back() });
  };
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
      {label ? (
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
      {error ? <Note>{error.message}</Note> : null}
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
      <Button label={`Ajouter ${where}`} onPress={submit} disabled={!ready} />
    </Sheet>
  );
}
