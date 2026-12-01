import { router } from "expo-router";
import { useTranslation } from "react-i18next";

import { BackLink } from "@/components/BackLink";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";

import type { LegalParagraph } from "./legalTexts";

type LegalPageProps = { title: string; paragraphs: readonly LegalParagraph[] };

/** A static legal text (privacy, legal notice), reachable signed in or out. */
export function LegalPage({ title, paragraphs }: LegalPageProps) {
  const { t } = useTranslation();
  // Opened from a link or a reload there is no history: fall back to the app's root.
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <Screen
      header={
        <Header back>
          <BackLink label={t("auth.back")} onPress={back} />
        </Header>
      }
      contentClassName="gap-4 pt-1 pb-8"
    >
      <Text variant="title" className="mb-2">
        {title}
      </Text>
      {paragraphs.map(({ label, body }) => (
        <Text key={label} variant="callout">
          <Text variant="callout" strong>
            {label}
          </Text>{" "}
          : {body}
        </Text>
      ))}
    </Screen>
  );
}
