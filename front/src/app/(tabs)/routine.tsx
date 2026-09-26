import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { DaySelector, type DayChoice } from "@/components/DaySelector";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { ChangedDays } from "@/components/routine/ChangedDays";
import { DayLegend } from "@/components/routine/DayLegend";
import { FirstLaunch } from "@/components/routine/FirstLaunch";
import { MomentBand } from "@/components/routine/MomentBand";
import { RoutineHistory } from "@/components/routine/RoutineHistory";
import { Toast } from "@/components/routine/Toast";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";
import { DAYS } from "@/lib/days";
import { capitalize } from "@/lib/format";
import {
  MOMENTS, baseOf, changedDays, dayTags, isEmptyWeek, removeItem, savedAgo, setActive,
  type DayTag, type Moment, type Week,
} from "@/lib/routine";

type Undoable = { message: string; previous: Week };

export default function Routine() {
  const { store, latest, week, save, error, reset } = useRoutineWeek();
  const [choice, setChoice] = useState<DayChoice>("all");
  const [toast, setToast] = useState<Undoable | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const dismiss = useCallback(() => setToast(null), []);
  // /routine?history=1 (from Compte) opens the version history; closing drops the param.
  const { history } = useLocalSearchParams<{ history?: string }>();
  const closeHistory = () => {
    setHistoryOpen(false);
    if (history) router.setParams({ history: undefined });
  };

  if (store.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator accessibilityLabel="Chargement de ta routine" />
      </View>
    );
  }
  if (!store.error && isEmptyWeek(week)) return <FirstLaunch />;

  const day = choice === "all" ? null : DAYS.find((d) => d.day === choice)!;
  const apply = (next: Week, message: string) => {
    reset();
    save(next);
    setToast({ message, previous: week });
  };
  const add = (moment: Moment) =>
    router.push({ pathname: "/add-product", params: { moment, ...(day ? { day: day.day } : {}) } });

  const tagsOf = (moment: Moment): DayTag[] =>
    day ? dayTags(week, moment, day.day) : baseOf(week, moment).map((item) => ({ ...item, only: false }));
  const onTag = (moment: Moment, tag: DayTag) => {
    if (!day) return apply(removeItem(week, moment, tag.name, "all"), `${tag.name} retiré de la routine`);
    if (tag.only) return apply(removeItem(week, moment, tag.name, day.day), `${tag.name} retiré le ${day.name}`);
    const state = tag.active ? "désactivé" : "réactivé";
    apply(setActive(week, moment, tag.name, !tag.active, day.day), `${tag.name} ${state} le ${day.name}`);
  };
  const tagLabel = (tag: DayTag) => {
    if (!day) return `${tag.name}. Toucher pour le retirer de la routine`;
    if (tag.only) return `${tag.name}, seulement le ${day.name}. Toucher pour le retirer`;
    return `${tag.name}${tag.active ? "" : ", désactivé"}. Toucher pour le ${tag.active ? "désactiver" : "réactiver"} le ${day.name}`;
  };

  return (
    <Screen
      bottomInset={false}
      header={
        <Header
          right={<IconButton icon="history" label="Historique des versions" size={22} onPress={() => setHistoryOpen(true)} />}
        >
          <View>
            <Text variant="title">{day ? capitalize(day.name) : "Ma routine"}</Text>
            {!day && latest ? (
              <Text variant="cap">{`V${latest.version}, enregistrée ${savedAgo(latest.created_at)}`}</Text>
            ) : null}
          </View>
        </Header>
      }
      contentClassName={day ? "gap-5 pt-0.5 pb-3" : "gap-3 pt-3 pb-3"}
      footerClassName="pb-0"
      footer={
        <>
          {error ? (
            <Toast message={error.message} onDismiss={reset} />
          ) : toast ? (
            <Toast
              message={toast.message}
              action="Annuler"
              onAction={() => {
                save(toast.previous);
                setToast(null);
              }}
              onDismiss={dismiss}
            />
          ) : null}
          <DaySelector value={choice} onChange={setChoice} changed={changedDays(week)} />
        </>
      }
    >
      {store.error ? <Note>{store.error.message}</Note> : null}
      {day ? (
        <Text variant="cap">{`Ta base, plus ce qui change ce jour-là. Touche un produit pour le désactiver le ${day.name}.`}</Text>
      ) : null}
      {MOMENTS.map((moment) => (
        <MomentBand
          key={moment}
          moment={moment}
          caption={day ? day.name : "chaque jour"}
          tags={tagsOf(moment)}
          onTag={(tag) => onTag(moment, tag)}
          tagLabel={tagLabel}
          onAdd={() => add(moment)}
        />
      ))}
      {day ? <DayLegend /> : <ChangedDays week={week} onOpen={setChoice} />}
      <RoutineHistory versions={store.data?.versions ?? []} visible={historyOpen || !!history} onClose={closeHistory} />
    </Screen>
  );
}
