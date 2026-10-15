import { Field } from "@/components/Field";
import { FormLabel } from "@/components/FormLabel";

// The API caps the stored profile at 2000 characters (MAX_TEXT): leave room for the city line.
const MAX_CITY = 80;
const MAX_PROFILE = 2000 - MAX_CITY - "\nVille : ".length;

type ProfileFieldsProps = {
  value: { profile: string; city: string };
  onChange: (value: { profile: string; city: string }) => void;
  label?: string;
};

/** The skin profile, with the questions that make it useful, and the city on its own field. */
export function ProfileFields({ value, onChange, label = "Profil de peau" }: ProfileFieldsProps) {
  return (
    <>
      <FormLabel
        label={label}
        guide="Ton âge, ton type de peau, ce qui la fait réagir (un produit, le soleil, le froid), une grossesse ou un allaitement en cours."
      >
        <Field
          accessibilityLabel={label}
          placeholder="32 ans, peau mixte, rougit au froid, ne supporte pas les parfums"
          value={value.profile}
          onChangeText={(profile) => onChange({ ...value, profile })}
          multiline
          maxLength={MAX_PROFILE}
          style={{ minHeight: 88, textAlignVertical: "top" }}
        />
      </FormLabel>
      <FormLabel label="Ville ou région" hint="Le climat et le calcaire de l’eau jouent sur la peau.">
        <Field
          accessibilityLabel="Ville ou région"
          placeholder="Lyon"
          value={value.city}
          onChangeText={(city) => onChange({ ...value, city })}
          maxLength={MAX_CITY}
          autoComplete="off"
        />
      </FormLabel>
    </>
  );
}
