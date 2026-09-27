import { useState } from "react";
import { Modal } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Field } from "@/components/Field";
import { Fine } from "@/components/Fine";
import { IconButton } from "@/components/IconButton";
import { Sheet } from "@/components/Sheet";
import { useOwnProduct } from "@/hooks/useProducts";

// Must match the API's MAX_NAME.
const MAX_NAME = 120;

/** V4-Ajout-chez-moi: a product owned but put in no routine. */
export function OwnProductSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const own = useOwnProduct();
  const label = name.trim();
  const submit = () => label && own.mutate(label, { onSuccess: onClose });
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title="Ajouter à mes produits" onClose={onClose}>
        <Field
          icon="search"
          accessibilityLabel="Nom du produit"
          placeholder="Nom du produit"
          value={name}
          onChangeText={setName}
          maxLength={MAX_NAME}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={submit}
          trailing={name ? <IconButton icon="close" label="Effacer" size={18} onPress={() => setName("")} /> : null}
        />
        <Fine icon="info">Il ne rejoint aucune routine. Tu pourras l’ajouter à ta routine ou à un essai quand tu voudras.</Fine>
        <ErrorText error={own.error} />
        <Button label="Ajouter à mes produits" onPress={submit} disabled={!label} loading={own.isPending} />
      </Sheet>
    </Modal>
  );
}
