import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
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
import { PausedAnalysis } from "@/components/home/PausedAnalysis";
import { LatestAnalysis } from "@/components/home/LatestAnalysis";
import { ObservedRow } from "@/components/home/ObservedRow";
import { UnsavedRoutine } from "@/components/home/UnsavedRoutine";
import { jobStatus, useLatestJob } from "@/hooks/analysisJob";
import { jobHref, useLaunchAnalysis } from "@/hooks/analysisRun";
import {
  changeNote,
  firstAdjustment,
  hasActiveProduct,
  routineCaption,
} from "@/hooks/homeSummary";
import { useProfile } from "@/hooks/useProfile";
import { useRoutineState } from "@/hooks/routineState";
import { summarizeObserved } from "@/lib/concerns";
import { formatToday } from "@/lib/format";

/** Ma peau (V2-Accueil): the latest analysis, what to do first, and the next analysis. */
export default function Home() {
  const { t } = useTranslation();
  // Three small reads in parallel: the analyses (without product sheets), the
  // profile and the routine versions.
  const routine = useRoutineState();
  const { analyses, versions } = routine.queries;
  const profile = useProfile();
  const reads = [analyses, profile, versions];
  const [opened, setSheet] = useState<{ hint?: string } | null>(null);
  // "Modifier mes symptômes" from a refusal lands here with the sheet open.
  const { observe } = useLocalSearchParams<{ observe?: string }>();
  const sheet = opened ?? (observe ? {} : null);
  const { data: job } = useLatestJob();
  const status = jobStatus(job);
  const { launch } = useLaunchAnalysis();

  const header = (
    <Header
      right={
        <IconButton
          icon="user"
          label={t("home.account")}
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
            accessibilityLabel={t("common.loading")}
            className="text-ink2"
          />
        ) : (
          <>
            <Text tone="ink2" className="text-center">
              {reads.find((r) => r.error)?.error?.message}
            </Text>
            <Button
              label={t("common.retry")}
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

  const openAnalysis = () =>
    latest &&
    router.push({ pathname: "/analysis", params: { id: latest.id } });
  // Ma peau only analyses the current routine against what bothers the user today.
  const analyse = () =>
    hasSymptoms ? launch("symptoms") : setSheet({ hint: t("home.fillFirst") });

  const change = changeNote(latest, currentVersion, profile.data);
  const footer =
    latest || canAnalyse ? (
      <HomeFooter
        canAnalyse={canAnalyse}
        upToDate={!!latest && !change}
        change={change}
        onAnalyse={analyse}
        running={status === "running" || status === "paused"}
        onResume={() => job && router.push(jobHref(job))}
      />
    ) : (
      <Button
        label={t("home.addProducts")}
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
      {/* Paused while the person was elsewhere ("Continuer en arrière-plan"): it waits for them. */}
      {job && status === "paused" ? (
        <PausedAnalysis count={job.pending_products.length} onOpen={() => router.push(jobHref(job))} />
      ) : null}
      {/* A trial's failed run stays on its own screen: Ma peau never speaks of trials. */}
      {job && status === "failed" && routine.versions.some((v) => v.version === job.routine_version) ? (
        job.refusal ? (
          <FailedAnalysis error={job.error} label={t("home.editSymptoms")} icon={job.refusal === "medical_sign" ? "doctor" : "help"} onRetry={() => setSheet({})} />
        ) : (
          <FailedAnalysis error={job.error} onRetry={analyse} />
        )
      ) : null}
      {latest ? (
        <>
          <LatestAnalysis analysis={latest} onOpen={openAnalysis} />
          {adjustment ? (
            <FirstAdjustment adjustment={adjustment} onPress={openAnalysis} />
          ) : null}
        </>
      ) : (
        <HomeEmpty
          routine={routineCaption(current)}
          observed={summarizeObserved(concerns, symptoms)}
          onEditObserved={() => setSheet({})}
        />
      )}
      {latest ? (
        <ObservedRow concerns={concerns} symptoms={symptoms} onEdit={() => setSheet({})} />
      ) : null}
      <ContextSheet
        visible={sheet !== null}
        hint={sheet?.hint}
        onClose={() => {
          setSheet(null);
          if (observe) router.setParams({ observe: undefined });
        }}
        context={profile.data}
      />
    </Screen>
  );
}
