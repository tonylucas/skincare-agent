import { View } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";

type SaveBarProps = { onCancel: () => void; onSave: () => void; saving: boolean; error: Error | null };

/** Above the day selector while the routine has unsaved changes: Annuler / Enregistrer. */
export function SaveBar({ onCancel, onSave, saving, error }: SaveBarProps) {
  return (
    <>
      <ErrorText error={error} />
      <View className="flex-row gap-2 pb-1.5">
        <View className="flex-1">
          <Button label="Annuler" variant="soft" onPress={onCancel} disabled={saving} />
        </View>
        <View className="flex-1">
          <Button label="Enregistrer" onPress={onSave} loading={saving} />
        </View>
      </View>
    </>
  );
}
