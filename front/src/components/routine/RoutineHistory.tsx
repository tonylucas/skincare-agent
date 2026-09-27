import { Modal, ScrollView } from "react-native";

import type { RoutineVersion } from "@/api/types";
import { Plate } from "@/components/Plate";
import { PlateRow } from "@/components/PlateRow";
import { Sheet } from "@/components/Sheet";
import { savedAgo, toWeek } from "@/lib/routine";
import { currentOf } from "@/lib/versions";

type RoutineHistoryProps = { versions: RoutineVersion[]; visible: boolean; onClose: () => void };

const countProducts = (version: RoutineVersion) =>
  new Set(Object.values(toWeek(version.days)).flatMap((d) => [...d.morning, ...d.evening].map((i) => i.name))).size;

/** "Historique des versions": read-only, newest first, the routine and the trials named. */
export function RoutineHistory({ versions, visible, onClose }: RoutineHistoryProps) {
  const current = currentOf(versions)?.version;
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Sheet title="Historique des versions" onClose={onClose}>
        <ScrollView className="max-h-[420px]">
          <Plate>
            {[...versions].reverse().map((version) => {
              const count = countProducts(version);
              const kind =
                version.version === current ? "ta routine actuelle" : version.adopted_at ? "ancienne routine" : "essai";
              return (
                <PlateRow
                  key={version.version}
                  title={`V${version.version}, ${kind}`}
                  caption={`Enregistrée ${savedAgo(version.created_at)}, ${count} produit${count > 1 ? "s" : ""}`}
                />
              );
            })}
          </Plate>
        </ScrollView>
      </Sheet>
    </Modal>
  );
}
