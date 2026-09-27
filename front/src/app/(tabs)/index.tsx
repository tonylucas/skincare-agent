import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/Button";
import { Fine } from "@/components/Fine";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { ContextSheet } from "@/components/home/ContextSheet";
import { FirstAdjustment } from "@/components/home/FirstAdjustment";
import { HomeEmpty } from "@/components/home/HomeEmpty";
import { HomeFooter } from "@/components/home/HomeFooter";
import { FailedAnalysis } from "@/components/home/FailedAnalysis";
import { LatestAnalysis } from "@/components/home/LatestAnalysis";
import { ObservedRow } from "@/components/home/ObservedRow";
import { UnsavedRoutine } from "@/components/home/UnsavedRoutine";
import { jobStatus, useLatestJob } from "@/hooks/analysisJob";
import { jobHref, useLaunchAnalysis, type AnalysisKind } from "@/hooks/analysisRun";
import {
  firstAdjustment,
  hasActiveProduct,
  latestAnalysis,
  reviewBaseline,
} from "@/hooks/homeSummary";
import { useAnalyses } from "@/hooks/useAnalyses";
import { useProfile } from "@/hooks/useProfile";
import { useRoutineVersions } from "@/hooks/useRoutineVersions";
import { formatToday } from "@/lib/format";
import { currentOf, routineAnalyses } from "@/lib/versions";

const FILL_FIRST =
  "Décris d’abord ce que tu observes : l’analyse part de tes symptômes.";

/** Ma peau (V2-Accueil): the latest analysis, what to do first, and the next analysis. */
export default function Home() {
  // Three small reads in parallel: the analyses (without product sheets), the
  // profile and the routine versions.
  const analyses = useAnalyses();
  const profile = useProfile();
  const versions = useRoutineVersions();
  const reads = [analyses, profile, versions];
  const [sheet, setSheet] = useState<{ hint?: string } | null>(null);
  const { data: job } = useLatestJob();
  const status = jobStatus(job);
  const { launch } = useLaunchAnalysis();

  const header = (
    <Header
      right={
        <IconButton
          icon="user"
          label="Compte"
          onPress={() => router.push("/account")}
        />
      }
    >
      <Text variant="cap">{formatToday()}</Text>
    </Header>
  );

  if (!analyses.data || !profile.data || !versions.data) {
    return (
      <Screen
        bottomInset={false}
        header={header}
        contentClassName="items-center justify-center gap-4"
      >
        {reads.some((r) => r.isPending && !r.error) ? (
          <ActivityIndicator
            accessibilityLabel="Chargement"
            className="text-ink2"
          />
        ) : (
          <>
            <Text tone="ink2" className="text-center">
              {reads.find((r) => r.error)?.error?.message}
            </Text>
            <Button
              label="Réessayer"
              variant="soft"
              onPress={() => reads.forEach((r) => r.error && r.refetch())}
            />
          </>
        )}
      </Screen>
    );
  }

  const { symptoms, profile: skin } = profile.data;
  // The routine's analyses only: a trial's evaluation shows with the trial.
  const ofRoutine = routineAnalyses(analyses.data, versions.data);
  const latest = latestAnalysis(ofRoutine);
  const current = currentOf(versions.data);
  const adjustment = firstAdjustment(latest?.adjustments);
  const currentVersion = current?.version ?? null;
  const canAnalyse = hasActiveProduct(current);
  const hasSymptoms = !!symptoms.trim();
  const reviewVersion =
    latest &&
    currentVersion !== null &&
    currentVersion !== latest.routine_version &&
    reviewBaseline(ofRoutine)
      ? currentVersion
      : null;

  const openAnalysis = () =>
    latest &&
    router.push({ pathname: "/analysis", params: { id: latest.id } });
  const run = (kind: AnalysisKind) => {
    if (kind === "symptoms" && !hasSymptoms)
      return setSheet({ hint: FILL_FIRST });
    launch(kind);
  };

  const footer =
    latest || canAnalyse ? (
      <HomeFooter
        reviewVersion={reviewVersion}
        canAnalyse={canAnalyse}
        onReview={() => run("review")}
        onSymptoms={() => run("symptoms")}
        running={status === "running"}
        onResume={() => job && router.push(jobHref(job))}
      />
    ) : (
      <>
        <Button
          label="Ajouter mes produits"
          onPress={() => router.push("/routine")}
        />
        <View className="items-center pt-1">
          <Fine>Conseils cosmétiques, pas un avis médical.</Fine>
        </View>
      </>
    );

  return (
    <Screen
      bottomInset={false}
      header={header}
      footer={footer}
      contentClassName={latest ? "gap-4 pt-1" : "gap-5 pt-9"}
    >
      <UnsavedRoutine />
      {job && status === "failed" ? (
        <FailedAnalysis error={job.error} onRetry={() => run(job.kind)} />
      ) : null}
      {latest ? (
        <>
          <LatestAnalysis analysis={latest} onOpen={openAnalysis} />
          {adjustment ? (
            <FirstAdjustment adjustment={adjustment} onPress={openAnalysis} />
          ) : null}
        </>
      ) : (
        <HomeEmpty hasProducts={canAnalyse} hasSymptoms={hasSymptoms} />
      )}
      {latest || canAnalyse ? (
        <ObservedRow symptoms={symptoms} onEdit={() => setSheet({})} />
      ) : null}
      <ContextSheet
        visible={sheet !== null}
        hint={sheet?.hint}
        onClose={() => setSheet(null)}
        symptoms={symptoms}
        profile={skin}
      />
    </Screen>
  );
}
