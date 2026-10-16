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
  if (running) {
    return (
      <>
        <Button label="Voir l’analyse en cours" onPress={onResume} />
        <View className="pt-1">
          <Fine icon="info">Une analyse à la fois : son résultat s’affichera ici.</Fine>
        </View>
      </>
    );
  }
  if (upToDate) {
    return (
      <>
        <Text variant="cap" className="text-center">
          Rien n’a changé depuis ta dernière analyse. Modifie ta routine ou ce
          que tu observes pour la relancer.
        </Text>
        <Button label="Analyser ma peau" variant="soft" disabled />
      </>
    );
  }
  return (
    <>
      {change ? <Note>{change}</Note> : null}
      <Button label="Analyser ma peau" onPress={onAnalyse} disabled={!canAnalyse} />
      {canAnalyse ? null : (
        <View className="pt-1">
          <Fine icon="info">
            Ajoute au moins un produit actif à ta routine pour lancer une analyse.
          </Fine>
        </View>
      )}
    </>
  );
}
