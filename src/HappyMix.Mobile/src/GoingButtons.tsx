import { View } from 'react-native';
import { useText } from './server';
import { Button } from './ui';

export function GoingButtons({ mine, onAnswer }: { mine: boolean | null; onAnswer: (going: boolean) => void }) {
  const t = useText();
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button
        style={{ flex: 1 }}
        selected={mine === true}
        icon={mine ? 'check' : undefined}
        onPress={() => onAnswer(true)}
      >
        {t('Needs_Going')}
      </Button>
      <Button style={{ flex: 1 }} selected={mine === false} onPress={() => onAnswer(false)}>
        {t('Needs_Cant')}
      </Button>
    </View>
  );
}
