import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { finishSignIn, useSettings } from '../src/session';
import { useColors } from '../src/theme';

const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : null);

/** Where the browser's link happymix://signed-in leads. */
export default function SignedIn() {
  const colors = useColors();
  const { status } = useSettings();
  const { code, state } = useLocalSearchParams();
  const [done, setDone] = useState(false);
  useEffect(() => {
    void finishSignIn(one(code), one(state)).then(() => setDone(true));
  }, [code, state]);
  if (done) return <Redirect href={status === 'in' ? '/' : '/sign-in'} />;
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.mint} size="large" />
    </View>
  );
}
