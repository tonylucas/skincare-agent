import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator } from "react-native";

import { Button } from "@/components/Button";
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
import { firstAdjustment, hasActiveProduct, isUpToDate } from "@/hooks/homeSummary";
import { useProfile } from "@/hooks/useProfile";
import { useRoutineState } from "@/hooks/routineState";
import { formatToday } from "@/lib/format";

const FILL_FIRST =
  "Décris d’abord ce que tu observes : l’analyse part de tes symptômes.";

/** Ma peau (V2-Accueil): the latest analysis, what to do first, and the next analysis. */
export default function Home() {
  // Three small reads in parallel: the analyses (without product sheets), the
  // profile and the routine versions.
  const routine = useRoutineState();
  const { analyses, versions } = routine.queries;
  const profile = useProfile();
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

  const { concerns, symptoms } = profile.data;
  const { latest, current } = routine;
  const adjustment = firstAdjustment(latest?.adjustments);
  const currentVersion = current?.version ?? null;
  const canAnalyse = hasActiveProduct(current);
  const hasSymptoms = concerns.length > 0 || !!symptoms.trim();
  const reviewVersion =
    latest &&
    currentVersion !== null &&
    currentVersion !== latest.routine_version &&
    routine.baseline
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
        upToDate={isUpToDate(latest, currentVersion, profile.data)}
        onReview={() => run("review")}
        onSymptoms={() => run("symptoms")}
        running={status === "running"}
        onResume={() => job && router.push(jobHref(job))}
      />
    ) : (
      <Button
        label="Ajouter mes produits"
        onPress={() => router.push("/routine")}
      />
    );

  return (
    <Screen
      bottomInset={false}
      header={header}
      footer={footer}
      contentClassName={latest ? "gap-4 pt-1" : "gap-5 pt-9"}
    >
      <UnsavedRoutine />
      {/* A trial's failed run stays on its own screen: Ma peau never speaks of trials. */}
      {job && status === "failed" && routine.versions.some((v) => v.version === job.routine_version) ? (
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
        <ObservedRow concerns={concerns} symptoms={symptoms} onEdit={() => setSheet({})} />
      ) : null}
      <ContextSheet
        visible={sheet !== null}
        hint={sheet?.hint}
        onClose={() => setSheet(null)}
        context={profile.data}
      />
    </Screen>
  );
}
