import { useEffect, useState } from 'react';
import { TextInput } from 'react-native';
import { useColors } from '../theme';

/** A small number that is saved when one leaves it; a wrong one goes back. */
export function NumberField({
  label,
  value,
  placeholder,
  isAllowed,
  onSave,
}: {
  label: string;
  value: number | null;
  /** What counts while it is empty; without it the field can't be left empty. */
  placeholder?: string;
  isAllowed: (text: string) => boolean;
  onSave: (value: number | null) => void;
}) {
  const colors = useColors();
  const saved = value === null ? '' : String(value);
  const [text, setText] = useState(saved);
  // A number saved elsewhere replaces what is shown.
  useEffect(() => setText(saved), [saved]);
  return (
    <TextInput
      accessibilityLabel={label}
      value={text}
      placeholder={placeholder}
      placeholderTextColor={colors.subtle}
      inputMode="numeric"
      onChangeText={setText}
      onBlur={() => {
        const next = text.trim();
        if (next === saved) return;
        if (next === '' && placeholder !== undefined) onSave(null);
        else if (isAllowed(next)) onSave(Number(next));
        else setText(saved);
      }}
      style={{
        width: 88,
        minHeight: 46,
        paddingHorizontal: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        color: colors.text,
        fontSize: 16,
      }}
    />
  );
}
