import { useLocalSearchParams } from 'expo-router';
import { Profile } from '../../src/profile/Profile';
import { useServer } from '../../src/server';

export default function Me() {
  const { session } = useServer();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <Profile id={session.userId} tab={tab} />;
}
