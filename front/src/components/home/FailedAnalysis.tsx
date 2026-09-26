import { View } from "react-native";

import { Note } from "@/components/Note";
import { TextLink } from "@/components/TextLink";

type FailedAnalysisProps = { error: string | null; onRetry: () => void };

/** Ma peau, when the latest analysis job failed (or was interrupted by a restart). */
export function FailedAnalysis({ error, onRetry }: FailedAnalysisProps) {
  return (
    <View>
      <Note icon="retry">La dernière analyse a échoué : {error ?? "réessaie dans un instant."}</Note>
      <TextLink label="Relancer l’analyse" small onPress={onRetry} />
    </View>
  );
}
