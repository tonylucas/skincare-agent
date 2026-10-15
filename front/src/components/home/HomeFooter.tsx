import { View } from "react-native";

import { Button } from "@/components/Button";
import { Fine } from "@/components/Fine";
import { Note } from "@/components/Note";

type HomeFooterProps = {
  /** Current routine version when it differs from the latest analysis: a review is offered. */
  reviewVersion: number | null;
  /** False when the routine has no active product: nothing to analyse. */
  canAnalyse: boolean;
  /** The latest analysis already covers this routine, these symptoms and this profile: nothing new to analyse. */
  upToDate: boolean;
  onReview: () => void;
  onSymptoms: () => void;
  /** The latest job is running (server-side, survives a reload): one at a time, it spends a credit. */
  running: boolean;
  onResume: () => void;
};

/** Evaluate the changed routine, or analyse the symptoms. */
export function HomeFooter({
  reviewVersion,
  canAnalyse,
  upToDate,
  onReview,
  onSymptoms,
  running,
  onResume,
}: HomeFooterProps) {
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
  const hint = canAnalyse ? null : (
    <View className="pt-1">
      <Fine icon="info">
        Ajoute au moins un produit actif à ta routine pour lancer une analyse.
      </Fine>
    </View>
  );
  if (upToDate) {
    return (
      <Fine icon="info">
        Modifie ta routine, tes symptômes ou ton profil pour lancer une nouvelle analyse.
      </Fine>
    );
  }
  if (reviewVersion === null) {
    return (
      <>
        <Button
          label="Analyser mes symptômes"
          onPress={onSymptoms}
          disabled={!canAnalyse}
        />
        {hint}
      </>
    );
  }
  return (
    <>
      <Note>
        Ta routine a changé depuis cette analyse. Vois ce que la V
        {reviewVersion} corrige.
      </Note>
      <Button
        label={`Évaluer ma routine V${reviewVersion}`}
        onPress={onReview}
        disabled={!canAnalyse}
      />
      <Button
        label="Analyser plutôt mes symptômes"
        variant="quiet"
        onPress={onSymptoms}
        disabled={!canAnalyse}
      />
      {hint}
    </>
  );
}
