import { LegalPage } from "@/components/account/LegalPage";
import { PRIVACY } from "@/components/account/legalTexts";

export default function Privacy() {
  return <LegalPage title="Confidentialité" paragraphs={PRIVACY} />;
}
