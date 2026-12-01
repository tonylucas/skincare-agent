import { router } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/Button";
import { Header } from "@/components/Header";
import { HomeEmpty } from "@/components/home/HomeEmpty";
import { Screen } from "@/components/Screen";
import type { Moment } from "@/lib/routine";

const add = (moment: Moment) => router.push({ pathname: "/add-product", params: { moment } });

/** Empty routine: the first-launch state (Etat-premier-lancement), same copy as Ma peau. */
export function FirstLaunch() {
  const { t } = useTranslation();
  return (
    <Screen
      bottomInset={false}
      header={<Header />}
      contentClassName="pt-9"
      footer={
        <>
          <Button label={t("routine.firstLaunch.morning")} onPress={() => add("morning")} />
          <Button label={t("routine.firstLaunch.evening")} variant="quiet" onPress={() => add("evening")} />
        </>
      }
    >
      <HomeEmpty />
    </Screen>
  );
}
