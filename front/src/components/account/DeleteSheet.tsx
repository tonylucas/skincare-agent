import { ActivityIndicator, Modal, Pressable, Text as NativeText } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useDeleteAccount } from "@/hooks/accountMutations";

/** Confirmation step before erasing the account for good. */
export function DeleteSheet({ onClose }: { onClose: () => void }) {
  const remove = useDeleteAccount();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title="Supprimer mon compte ?" onClose={onClose}>
        <Text variant="callout" tone="ink2">
          Efface définitivement le compte, les routines, les analyses et les conversations. C’est irréversible.
        </Text>
        <ErrorText error={remove.error} />
        {/* Button has no destructive variant: same .btn geometry, in the low colour. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Supprimer définitivement"
          accessibilityState={{ busy: remove.isPending, disabled: remove.isPending }}
          disabled={remove.isPending}
          onPress={() => remove.mutate()}
          className="min-h-[54px] w-full flex-row items-center justify-center gap-2 rounded-2xl bg-low px-5 active:opacity-80"
        >
          {remove.isPending ? <ActivityIndicator className="text-on-ink" /> : null}
          <NativeText className="font-sans-semibold text-[17px] leading-[22px] text-on-ink">
            Supprimer définitivement
          </NativeText>
        </Pressable>
        <Button label="Annuler" variant="quiet" onPress={onClose} />
      </Sheet>
    </Modal>
  );
}
