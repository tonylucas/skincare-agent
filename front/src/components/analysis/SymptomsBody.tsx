import type { Analysis } from "@/api/types";
import { Fine } from "@/components/Fine";

import { AdjustmentList } from "./AdjustmentList";
import { CauseList } from "./CauseList";
import { ProductList } from "./ProductList";

/** V2-Resultat below the verdict: changes, causes, product sheets. */
export function SymptomsBody({ analysis }: { analysis: Analysis }) {
  return (
    <>
      <AdjustmentList
        title="Ce qu’il faut changer"
        adjustments={analysis.adjustments ?? []}
      />
      <CauseList title="Ce qui l’explique" causes={analysis.causes ?? []} />
      <ProductList products={analysis.products ?? []} />
      <Fine icon="info" className="pb-5 pt-2">
        Conseils cosmétiques, pas un avis médical. Une lésion qui change, saigne
        ou fait mal se montre à un médecin.
      </Fine>
    </>
  );
}
