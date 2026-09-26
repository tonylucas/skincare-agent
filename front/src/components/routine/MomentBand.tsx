import { Band } from "@/components/Band";
import { Tag } from "@/components/Tag";
import type { DayTag, Moment } from "@/lib/routine";

import { OnlyTag } from "./OnlyTag";

type MomentBandProps = {
  moment: Moment;
  /** "chaque jour", or the day's name. */
  caption: string;
  tags: DayTag[];
  onTag: (tag: DayTag) => void;
  /** Spoken label of a tag: what touching it does. */
  tagLabel: (tag: DayTag) => string;
  onAdd: () => void;
};

/** One moment of the routine: its products as tags, then "+ Ajouter". */
export function MomentBand({ moment, caption, tags, onTag, tagLabel, onAdd }: MomentBandProps) {
  const am = moment === "morning";
  return (
    <Band moment={am ? "am" : "pm"} title={am ? "Matin" : "Soir"} caption={caption}>
      {tags.map((tag) =>
        tag.only ? (
          <OnlyTag
            key={tag.name}
            label={tag.name}
            inactive={!tag.active}
            onPress={() => onTag(tag)}
            accessibilityLabel={tagLabel(tag)}
          />
        ) : (
          <Tag
            key={tag.name}
            label={tag.name}
            variant={tag.active ? "normal" : "inactive"}
            onPress={() => onTag(tag)}
            accessibilityLabel={tagLabel(tag)}
          />
        ),
      )}
      <Tag label="Ajouter" variant="add" onPress={onAdd} accessibilityLabel={am ? "Ajouter au matin" : "Ajouter au soir"} />
    </Band>
  );
}
