import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import Sortable from "react-native-sortables";

import { Band } from "@/components/Band";
import { Icon } from "@/components/Icon";
import { FINE_POINTER } from "@/lib/pointer";
import type { Moment } from "@/lib/routine";

/** A product at its step, with its difference from what it is compared with, if any. */
export type Step = { name: string; active: boolean; /** Not in the base: only on this day. */ only?: boolean;
  /** Removed by the unsaved edit: struck out, touched to put it back. */ removed?: boolean;
  /** A base product this day goes without: struck out like a removal. */ skipped?: boolean;
  /** The difference's pill: "Nouveau", "Retiré", "Sauté", "Le mardi". */ badge?: string };

// [row, step number, text] per band, after the mockup's .oitem and .onum.
const STYLES = {
  morning: {
    row: "bg-dawn-tag",
    plain: "",
    removed: "border-[1.5px] border-dashed border-dawn-ink",
    num: "bg-dawn-ink",
    numText: "text-dawn",
    text: "text-dawn-tag-ink",
    band: "text-dawn-ink",
  },
  evening: {
    row: "bg-night-tag",
    plain: "border border-night-line",
    removed: "border-[1.5px] border-dashed border-night-ink",
    num: "bg-night-ink",
    numText: "text-night",
    text: "text-night-ink",
    band: "text-night-ink",
  },
};

type OrderedBandProps = {
  moment: Moment;
  /** The day's name, when a single day is shown. */
  caption?: string;
  steps: Step[];
  /** The names in their new order, once a product is dropped or moved from a screen reader. */
  onReorder: (names: string[]) => void;
  onPress: (step: Step) => void;
  /** Spoken label of a product: what touching it does. */
  stepLabel: (step: Step) => string;
  /** Spoken label of the cross, which does what touching the product does: "Retirer …". */
  removeLabel: (step: Step) => string;
  onAdd: () => void;
  /** The struck-out row's action: "Remettre", or a trial's "Annuler". */
  restoreLabel: string;
};

/**
 * One moment of the routine as the steps it is applied in: numbered, reordered by
 * dragging the grip (react-native-sortables), removed by the cross, then "Ajouter un
 * produit". A disabled product keeps its place but no number: it is not applied that day.
 */
export function OrderedBand({ moment, caption, steps, onReorder, onPress, stepLabel, removeLabel, onAdd, restoreLabel }: OrderedBandProps) {
  const style = STYLES[moment];
  const { t } = useTranslation();
  const numbers = new Map<string, number>();
  for (const step of steps) if (step.active && !step.removed) numbers.set(step.name, numbers.size + 1);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= steps.length) return;
    const names = steps.map((s) => s.name);
    names.splice(to, 0, names.splice(from, 1)[0]);
    onReorder(names);
  };

  return (
    <Band moment={moment === "morning" ? "am" : "pm"} title={t(`common.moments.${moment}`)} caption={caption}>
      <View className="w-full gap-1.5">
        <Sortable.Grid
          columns={1}
          rowGap={6}
          data={steps}
          keyExtractor={(step) => step.name}
          customHandle
          // A touch drag waits for a long press, so a swipe still scrolls; a mouse drags at
          // once, as on any desktop: holding still first is not what a mouse user does.
          dragActivationDelay={FINE_POINTER ? 0 : undefined}
          activeItemScale={1.02}
          onDragEnd={({ data }) => onReorder(data.map((step) => step.name))}
          renderItem={({ item: step, index }) => {
            const n = numbers.get(step.name);
            const gone = step.removed || step.skipped;
            return (
              <View
                className={`min-h-12 flex-row items-center gap-3 rounded-[14px] pl-2.5 pr-1 ${
                  gone ? style.removed : `${style.row} ${style.plain}`
                }`}
              >
                <View className={`h-6 w-6 items-center justify-center rounded-full ${n ? style.num : "opacity-40"}`}>
                  <Text className={`font-sans-bold text-[13px] leading-4 ${n ? style.numText : style.text}`}>{n ?? "–"}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={stepLabel(step)}
                  onPress={() => onPress(step)}
                  className="min-h-12 flex-1 justify-center py-1.5 active:opacity-70"
                >
                  {/* Canonical names run long: they wrap, never cut. */}
                  <Text
                    className={`font-sans-medium text-[15px] leading-5 ${style.text} ${step.active && !gone ? "" : "line-through opacity-70"}`}
                  >
                    {step.name}
                  </Text>
                </Pressable>
                {step.badge ? (
                  <View className={`min-h-[22px] justify-center rounded-full px-2 ${style.num}`}>
                    <Text className={`font-sans-bold text-[12px] leading-4 ${style.numText}`}>{step.badge}</Text>
                  </View>
                ) : null}
                {gone ? (
                  // Same action as the name, a bigger target; the name's label already says it.
                  <Pressable
                    onPress={() => onPress(step)}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    className="min-h-11 justify-center pl-1 pr-3 active:opacity-70"
                  >
                    <Text className={`font-sans-semibold text-[14px] leading-5 ${style.band}`}>{restoreLabel}</Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={removeLabel(step)}
                      onPress={() => onPress(step)}
                      className="h-11 w-10 items-center justify-center opacity-80 active:opacity-50"
                    >
                      <Icon name="close" size={18} className={style.text} />
                    </Pressable>
                    <Sortable.Handle>
                      <View
                        accessible
                        accessibilityRole="adjustable"
                        accessibilityLabel={t("routine.editor.move", { product: step.name, step: index + 1, total: steps.length })}
                        accessibilityActions={[
                          { name: "decrement", label: t("routine.editor.moveDown") },
                          { name: "increment", label: t("routine.editor.moveUp") },
                        ]}
                        onAccessibilityAction={(e) => move(index, index + (e.nativeEvent.actionName === "increment" ? -1 : 1))}
                        className="h-11 w-10 items-center justify-center opacity-75"
                      >
                        <Icon name="grip" size={20} className={style.text} />
                      </View>
                    </Sortable.Handle>
                  </>
                )}
              </View>
            );
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(`routine.editor.addTo.${moment}`)}
          onPress={onAdd}
          className={`min-h-11 flex-row items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] active:opacity-70 ${
            moment === "morning" ? "border-dawn-ink" : "border-night-ink"
          }`}
        >
          <Icon name="plus" size={18} className={style.band} />
          <Text className={`font-sans-semibold text-[15px] leading-5 ${style.band}`}>{t("routine.editor.add")}</Text>
        </Pressable>
      </View>
    </Band>
  );
}
