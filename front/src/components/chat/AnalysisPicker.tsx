import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { Text as Label } from "@/components/Text";
import type { ChatThread } from "@/hooks/chatThread";

type AnalysisPickerProps = {
  threads: ChatThread[];
  selected: ChatThread;
  onSelect: (version: number) => void;
};

/**
 * The header's small chip (.chip, 36 px, in a 44 px target) naming the analysis the chat
 * answers from, with a trailing chevron. Opens a sheet of the others.
 */
export function AnalysisPicker({ threads, selected, onSelect }: AnalysisPickerProps) {
  const [open, setOpen] = useState(false);
  const label = `Analyse du ${selected.date}`;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, routine V${selected.version}. Changer d’analyse`}
        onPress={() => setOpen(true)}
        className="min-h-11 justify-center active:opacity-70"
      >
        <View className="min-h-9 flex-row items-center gap-1.5 rounded-[22px] bg-sunken px-3">
          <Text className="font-sans-semibold text-[14px] leading-5 text-ink">{label}</Text>
          <Icon name="down" size={16} />
        </View>
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Sheet title="Discuter de quelle analyse ?" onClose={() => setOpen(false)}>
          <View>
            {threads.map((thread) => {
              const on = thread.version === selected.version;
              return (
                <Pressable
                  key={thread.version}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Analyse du ${thread.date}, routine V${thread.version}`}
                  onPress={() => {
                    onSelect(thread.version);
                    setOpen(false);
                  }}
                  className="min-h-[54px] flex-row items-center justify-between border-b border-line active:opacity-70"
                >
                  <View>
                    <Label strong>Analyse du {thread.date}</Label>
                    <Label variant="cap">Routine V{thread.version}</Label>
                  </View>
                  {on ? <Icon name="check" size={20} className="text-accent" /> : null}
                </Pressable>
              );
            })}
          </View>
        </Sheet>
      </Modal>
    </>
  );
}
