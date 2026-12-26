import { View } from 'react-native';
import { evidenceLook } from '@/features/names';
import { useText } from '../server';
import { named, useColors } from '../theme';
import { Txt } from '../ui';
import { Sign } from './Signs';

/** The site writes the colour as its own class. */
export function useEvidenceColor() {
  const colors = useColors();
  return (id: string) => named(colors, evidenceLook(id).color.replace('text-c-', '')) ?? colors.muted;
}

/** One evidence: its icon in its own color and its name. */
export function Evidence({
  id,
  note,
}: {
  id: string;
  /** What is special about it for this ghost: always shown, or a fake one. */
  note?: string;
}) {
  const t = useText();
  const color = useEvidenceColor();
  const { label, icon } = evidenceLook(id);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Sign icon={icon} size={24} color={color(id)} />
      <Txt size="small">{`${t(label)}${note ? ` (${note})` : ''}`}</Txt>
    </View>
  );
}
