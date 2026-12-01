import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button } from "@/components/Button";
import { Fine } from "@/components/Fine";
import { Note } from "@/components/Note";
import { Text } from "@/components/Text";

type HomeFooterProps = {
  /** False when the routine has no active product: nothing to analyse. */
  canAnalyse: boolean;
  /** The latest analysis already covers this routine, these symptoms and this profile: nothing new to analyse. */
  upToDate: boolean;
  /** What changed since the latest analysis (`changeNote`), shown above the button. */
  change: string | null;
  onAnalyse: () => void;
  /** The latest job is running (server-side, survives a reload): one at a time, it spends a credit. */
  running: boolean;
  onResume: () => void;
};

/** "Analyser ma peau": the current routine against what bothers the user today. */
export function HomeFooter({ canAnalyse, upToDate, change, onAnalyse, running, onResume }: HomeFooterProps) {
  const { t } = useTranslation();
  if (running) {
    return (
      <>
        <Button label={t("home.footer.resume")} onPress={onResume} />
        <View className="pt-1">
          <Fine icon="info">{t("home.footer.oneAtATime")}</Fine>
        </View>
      </>
    );
  }
  if (upToDate) {
    return (
      <>
        <Text variant="cap" className="text-center">
          {t("home.footer.upToDate")}
        </Text>
        <Button label={t("home.footer.analyse")} variant="soft" disabled />
      </>
    );
  }
  return (
    <>
      {change ? <Note>{change}</Note> : null}
      <Button label={t("home.footer.analyse")} onPress={onAnalyse} disabled={!canAnalyse} />
      {canAnalyse ? null : (
        <View className="pt-1">
          <Fine icon="info">
            {t("home.footer.needsProduct")}
          </Fine>
        </View>
      )}
    </>
  );
}
