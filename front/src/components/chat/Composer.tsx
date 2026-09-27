import { Field } from "@/components/Field";
import { IconButton } from "@/components/IconButton";
import { MAX_QUESTION } from "@/hooks/chatThread";

type ComposerProps = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  /** True while an answer is on its way: one question at a time. */
  busy: boolean;
};

/** The mockup's footer field with its round ink send button. */
export function Composer({ value, onChange, onSend, busy }: ComposerProps) {
  const ready = value.trim().length > 0 && !busy;
  const send = () => ready && onSend();
  return (
    <Field
      accessibilityLabel="Ta question"
      placeholder="Ta question"
      value={value}
      onChangeText={onChange}
      maxLength={MAX_QUESTION}
      returnKeyType="send"
      submitBehavior="submit"
      onSubmitEditing={send}
      trailing={
        <IconButton
          icon="send"
          label="Envoyer"
          size={20}
          onPress={send}
          disabled={!ready}
          className="bg-ink"
          iconClassName="text-on-ink"
        />
      }
    />
  );
}
