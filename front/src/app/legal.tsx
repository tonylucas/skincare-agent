import { useTranslation } from "react-i18next";

import { LegalPage } from "@/components/account/LegalPage";
import { CONTACT } from "@/components/account/legalTexts";

export default function Legal() {
  const { t } = useTranslation();
  return (
    <LegalPage
      title={t("legal.legalNotice.title")}
      paragraphs={t("legal.legalNotice.paragraphs", { returnObjects: true, contact: CONTACT })}
    />
  );
}
