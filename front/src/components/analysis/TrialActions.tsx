import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text as NativeText, View } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useAdoptVersion, useDeleteTrial } from "@/hooks/versionMutations";

type TrialActionsProps = { trial: number; current: number | undefined };

// Back to the tab under the modal, rather than a second Routine stacked on top.
const toRoutine = () => router.dismissTo("/routine");

/** Under a trial's evaluation: adopt it, keep the routine, or delete the trial. */
export function TrialActions({ trial, current }: TrialActionsProps) {
  const adopt = useAdoptVersion();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <ErrorText error={adopt.error} />
      <Button
        label="En faire ma routine actuelle"
        onPress={() => adopt.mutate(trial, { onSuccess: toRoutine })}
        loading={adopt.isPending}
      />
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button label={current ? `Garder la V${current}` : "Garder ma routine"} variant="soft" onPress={toRoutine} />
        </View>
        <View className="flex-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Supprimer l’essai V${trial}`}
            onPress={() => setConfirm(true)}
            className="min-h-[54px] w-full flex-row items-center justify-center gap-2 rounded-2xl bg-sunken px-5 active:opacity-80"
          >
            <Icon name="trash" size={20} className="text-low" />
            <NativeText className="font-sans-semibold text-[17px] leading-[22px] text-low">Supprimer</NativeText>
          </Pressable>
        </View>
      </View>
      {confirm ? <DeleteTrialSheet trial={trial} onClose={() => setConfirm(false)} /> : null}
    </>
  );
}

function DeleteTrialSheet({ trial, onClose }: { trial: number; onClose: () => void }) {
  const remove = useDeleteTrial();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title={`Supprimer l’essai V${trial} ?`} onClose={onClose}>
        <Text variant="callout" tone="ink2">
          Il disparaît de tes listes, avec son évaluation. Les autres versions gardent leur numéro.
        </Text>
        <ErrorText error={remove.error} />
        {/* Button has no destructive variant: same .btn geometry, in the low colour. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Supprimer la V${trial}`}
          accessibilityState={{ busy: remove.isPending, disabled: remove.isPending }}
          disabled={remove.isPending}
          onPress={() => remove.mutate(trial, { onSuccess: toRoutine })}
          className="min-h-[54px] w-full flex-row items-center justify-center gap-2 rounded-2xl bg-low px-5 active:opacity-80"
        >
          {remove.isPending ? <ActivityIndicator className="text-on-ink" /> : <Icon name="trash" size={20} className="text-on-ink" />}
          <NativeText className="font-sans-semibold text-[17px] leading-[22px] text-on-ink">{`Supprimer la V${trial}`}</NativeText>
        </Pressable>
        <Button label={`Garder la V${trial}`} variant="quiet" onPress={onClose} />
      </Sheet>
    </Modal>
  );
}
