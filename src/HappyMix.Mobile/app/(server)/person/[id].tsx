import { useLocalSearchParams } from 'expo-router';
import { Profile } from '../../../src/profile/Profile';

export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Profile key={id} id={id} />;
}
