import { useTranslation } from "react-i18next";

import { LegalPage } from "@/components/account/LegalPage";
import { CONTACT } from "@/components/account/legalTexts";

export default function Privacy() {
  const { t } = useTranslation();
  return (
    <LegalPage
      title={t("legal.privacy.title")}
      paragraphs={t("legal.privacy.paragraphs", { returnObjects: true, contact: CONTACT })}
    />
  );
}
