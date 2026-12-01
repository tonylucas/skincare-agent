import { useState } from "react";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const own = useOwnProduct();
  const label = name.trim();
  const submit = () => label && own.mutate(label, { onSuccess: onClose });
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title={t("products.own.title")} onClose={onClose}>
        <Field
          icon="search"
          accessibilityLabel={t("products.add.name")}
          placeholder={t("products.add.name")}
          value={name}
          onChangeText={setName}
          maxLength={MAX_NAME}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={submit}
          trailing={name ? <IconButton icon="close" label={t("products.add.clear")} size={18} onPress={() => setName("")} /> : null}
        />
        <Fine icon="info">{t("products.own.hint")}</Fine>
        <ErrorText error={own.error} />
        <Button label={t("products.own.title")} onPress={submit} disabled={!label} loading={own.isPending} />
      </Sheet>
    </Modal>
  );
}
