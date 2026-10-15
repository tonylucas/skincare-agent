import { router } from "expo-router";
import { Modal, Text as NativeText, View } from "react-native";

import { Button } from "@/components/Button";
import { Fine } from "@/components/Fine";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { useAccountQuotas } from "@/hooks/accountQuotas";
import { useLaunchAnalysis } from "@/hooks/analysisRun";
import { useSession } from "@/lib/session";

export type SavedRoutine = { version: number; added: number; removed: number };

type ReviewOfferSheetProps = { saved: SavedRoutine; onClose: () => void };

const plural = (n: number, word: string) => `${word}${n > 1 ? "s" : ""}`;

/** V2-Proposer-feuille: right after « Enregistrer », evaluate the new version in one tap. */
export function ReviewOfferSheet({ saved: { version, added, removed }, onClose }: ReviewOfferSheetProps) {
  // A shortcut to Ma peau's « Évaluer ma routine »: the run opens over Ma peau, where back leads.
  const { launch } = useLaunchAnalysis((href) => {
    router.navigate("/");
    router.push(href);
  });
  const { session } = useSession();
  const quotas = useAccountQuotas(!session?.user.is_anonymous);
  // Credits are spent once the day's quota is used up.
  const left = quotas.data && quotas.data.analyses.remaining + quotas.data.analyses.credits;
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Sheet title={`Routine V${version} enregistrée`} onClose={onClose}>
        {added || removed ? (
          <View className="-mt-2 flex-row gap-2">
            {added ? <Count tone="add" label={`+${added} ${plural(added, "ajouté")}`} /> : null}
            {removed ? <Count tone="rem" label={`−${removed} ${plural(removed, "retiré")}`} /> : null}
          </View>
        ) : null}
        <Text variant="callout" tone="ink2">
          Évalue-la pour voir ce qu’elle corrige de ta dernière analyse.
        </Text>
        <View className="gap-1">
          <Button
            label={`Évaluer ma routine V${version}`}
            onPress={() => {
              onClose();
              launch("review");
            }}
          />
          <Button label="Plus tard" variant="quiet" onPress={onClose} />
        </View>
        <Fine className="-mt-2 justify-center" textClassName="text-center">
          {left === undefined
            ? "Environ 1 minute."
            : `Environ 1 minute. Il te reste ${left} ${plural(left, "analyse")} aujourd’hui.`}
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
