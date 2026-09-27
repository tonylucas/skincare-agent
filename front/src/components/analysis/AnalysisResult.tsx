import { router } from "expo-router";

import type { StoredAnalysis } from "@/api/types";
import { BackLink } from "@/components/BackLink";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { Verdict } from "@/components/Verdict";
import { shortDate } from "@/lib/format";

import { AskField } from "./AskField";
import { ReviewBody } from "./ReviewBody";
import { SymptomsBody } from "./SymptomsBody";

/** A stored analysis: V2-Resultat for symptoms, V2-Revue for a review. */
export function AnalysisResult({ analysis }: { analysis: StoredAnalysis }) {
  const review = analysis.kind === "review";
  const meta = !review
    ? `Analyse de tes symptômes, routine V${analysis.routine_version}`
    : analysis.baseline_version != null
      ? `Ta routine V${analysis.routine_version}, face aux symptômes notés sur la V${analysis.baseline_version}`
      : `Évaluation de ta routine V${analysis.routine_version}`;
  const askChat = () =>
    router.push({
      pathname: "/chat",
      params: { version: String(analysis.routine_version) },
    });
  return (
    <Screen
      header={
        <Header
          back
          right={
            <Text variant="cap" className="pr-2">
              {shortDate(analysis.created_at)}
            </Text>
          }
        >
          <BackLink
            label="Ma peau"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/")
            }
          />
        </Header>
      }
      contentClassName="gap-4 pt-1"
      footer={
        <AskField
          label={
            review
              ? "Poser une question sur cette évaluation"
              : "Poser une question sur cette analyse"
          }
          onPress={askChat}
        />
      }
      footerClassName="border-t border-line bg-bg"
    >
      <Text variant="cap">{meta}</Text>
      {analysis.headline ? (
        <Text variant="display">{analysis.headline}</Text>
      ) : null}
      <Verdict analysis={analysis} />
      {analysis.summary ? <Text>{analysis.summary}</Text> : null}
      {review ? (
        <ReviewBody analysis={analysis} />
      ) : (
        <SymptomsBody analysis={analysis} />
      )}
    </Screen>
  );
}
