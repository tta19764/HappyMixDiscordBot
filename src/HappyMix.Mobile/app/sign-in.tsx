import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useText } from '../src/server';
import { signIn, useSettings } from '../src/session';
import { readSite } from '../src/site';
import { useColors } from '../src/theme';
import { Button, Icon, Screen, Txt } from '../src/ui';

export default function SignIn() {
  const t = useText();
  const colors = useColors();
  const { site } = useSettings();
  const [address, setAddress] = useState(site);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'Mobile_AddressWrong' | 'Mobile_SignInFailed'>();
  // An app built for one site doesn't ask for its address.
  const fixed = Boolean(process.env.EXPO_PUBLIC_SITE);
  const send = async () => {
    const target = readSite(address);
    if (!target) return setProblem('Mobile_AddressWrong');
    setProblem(undefined);
    setBusy(true);
    const done = await signIn(target).catch(() => false);
    setBusy(false);
    if (!done) setProblem('Mobile_SignInFailed');
  };
  return (
    <Screen>
      <View style={{ gap: 20, paddingTop: 72 }}>
        <Icon name="home" size={40} color={colors.mint} />
        <View style={{ gap: 6 }}>
          <Txt size="title">HappyMix</Txt>
          <Txt tone="muted">{t('Mobile_Lead')}</Txt>
        </View>
        {!fixed && (
          <View style={{ gap: 6 }}>
            <Txt size="small" bold>
              {t('Mobile_Address')}
            </Txt>
            <TextInput
              value={address}
              onChangeText={setAddress}
              accessibilityLabel={t('Mobile_Address')}
              placeholder="https://"
              placeholderTextColor={colors.subtle}
              autoCapitalize="none"
              autoCorrect={false}
              inputMode="url"
              onSubmitEditing={() => void send()}
              style={{
                minHeight: 48,
                borderWidth: 1,
                borderColor: colors.borderStrong,
                borderRadius: 8,
                paddingHorizontal: 14,
                fontSize: 16,
                color: colors.text,
                backgroundColor: colors.surface,
              }}
            />
            <Txt size="caption" tone="subtle">
              {t('Mobile_AddressHint')}
            </Txt>
          </View>
        )}
        {problem && (
          <Txt size="small" tone="danger">
            {t(problem)}
          </Txt>
        )}
        <Button kind="primary" busy={busy} onPress={() => void send()}>
          {t('Mobile_SignIn')}
        </Button>
      </View>
    </Screen>
  );
}
