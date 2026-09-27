import { LegalPage } from "@/components/account/LegalPage";
import { LEGAL } from "@/components/account/legalTexts";

export default function Legal() {
  return <LegalPage title="Mentions légales" paragraphs={LEGAL} />;
}
