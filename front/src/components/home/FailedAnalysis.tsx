import { View } from "react-native";

import { Note } from "@/components/Note";
import { TextLink } from "@/components/TextLink";

type FailedAnalysisProps = { error: string | null; onRetry: () => void };

/**
 * Ma peau, when the latest analysis job failed (or was interrupted). The server's error is
 * already a full sentence (a failure, an interruption or a quota refusal): shown as is.
 */
export function FailedAnalysis({ error, onRetry }: FailedAnalysisProps) {
  return (
    <View>
      <Note icon="retry">{error ?? "La dernière analyse n’a pas abouti."}</Note>
      <TextLink label="Relancer l’analyse" small onPress={onRetry} />
    </View>
  );
}
