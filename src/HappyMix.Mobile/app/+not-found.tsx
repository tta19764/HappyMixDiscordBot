import { router } from 'expo-router';
import { View } from 'react-native';
import { useText } from '../src/server';
import { Button, Screen, Txt } from '../src/ui';

/** A link that leads to no screen of the app. */
export default function NotFound() {
  const t = useText();
  return (
    <Screen>
      <View style={{ gap: 20, paddingTop: 72 }}>
        <View style={{ gap: 6 }}>
          <Txt bold tone="subtle">
            404
          </Txt>
          <Txt size="title">{t('NotFound_Title')}</Txt>
          <Txt tone="muted">{t('NotFound_Body')}</Txt>
        </View>
        <Button onPress={() => router.replace('/')}>{t('BackHome')}</Button>
      </View>
    </Screen>
  );
}
