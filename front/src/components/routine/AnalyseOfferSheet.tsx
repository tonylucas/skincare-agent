import { useTranslation } from "react-i18next";
import { Modal, Text as NativeText, View } from "react-native";

import { Button } from "@/components/Button";
import { Fine } from "@/components/Fine";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useAccountQuotas } from "@/hooks/accountQuotas";
import { useSession } from "@/lib/session";

export type SavedRoutine = { added: number; removed: number };

type AnalyseOfferSheetProps = {
  saved: SavedRoutine;
  /** Launched by the screen: this sheet unmounts at once, and the run's callbacks with it. */
  onAnalyse: () => void;
  onClose: () => void;
};

/** V2-Proposer-feuille: right after « Enregistrer », Ma peau's one action, « Analyser ma peau », in one tap. */
export function AnalyseOfferSheet({ saved: { added, removed }, onAnalyse, onClose }: AnalyseOfferSheetProps) {
  const { session } = useSession();
  const { t } = useTranslation();
  const quotas = useAccountQuotas(!session?.user.is_anonymous);
  // Credits are spent once the day's quota is used up.
  const left = quotas.data && quotas.data.analyses.remaining + quotas.data.analyses.credits;
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title={t("routine.offer.title")} onClose={onClose}>
        {added || removed ? (
          <View className="flex-row gap-2">
            {added ? <Count tone="add" label={t("routine.offer.added", { count: added })} /> : null}
            {removed ? <Count tone="rem" label={t("routine.offer.removed", { count: removed })} /> : null}
          </View>
        ) : null}
        <Text variant="callout" tone="ink2">
          {t("routine.offer.message")}
        </Text>
        <View className="gap-1">
          <Button
            label={t("home.footer.analyse")}
            onPress={() => {
              onClose();
              onAnalyse();
            }}
          />
          <Button label={t("routine.offer.later")} variant="quiet" onPress={onClose} />
        </View>
        <Fine className="-mt-2 justify-center" textClassName="text-center">
          {left === undefined
            ? t("routine.offer.duration")
            : t("routine.offer.durationLeft", { count: left })}
        </Fine>
      </Sheet>
    </Modal>
  );
}

/** The mockup's .cnt: a change count on its tone. */
function Count({ label, tone }: { label: string; tone: "add" | "rem" }) {
  const [bg, fg] = tone === "add" ? ["bg-accent-soft", "text-accent"] : ["bg-sunken", "text-ink2"];
  return (
    <View className={`min-h-7 flex-row items-center rounded-[14px] px-3 ${bg}`}>
      <NativeText className={`font-sans-semibold text-[14px] leading-[18px] ${fg}`}>{label}</NativeText>
    </View>
  );
}
