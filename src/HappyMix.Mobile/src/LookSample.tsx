import { View } from 'react-native';
import type { LookTile } from '@/api/generated';
import { nothing } from '@/looks/kinds';
import { BadgeIcon, Effect, Worn } from './looks';
import { useServer } from './server';
import { useColors } from './theme';
import { PersonName, Picture } from './ui';

/** What a look is like, on one's own picture and name. */
export function Sample({ look: { id, kind } }: { look: Pick<LookTile, 'id' | 'kind'> }) {
  const colors = useColors();
  const { session, person } = useServer();
  const { name, avatarUrl } = person(session.userId);
  return (
    <Worn value={() => ({ ...nothing, [kind]: id })}>
      <View
        importantForAccessibility="no-hide-descendants"
        style={{
          height: 84,
          paddingHorizontal: 8,
          borderRadius: 8,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surface2,
        }}
      >
        {kind === 'frame' ? (
          <Picture id={session.userId} name={name} url={avatarUrl} size={52} />
        ) : kind === 'badge' ? (
          <BadgeIcon look={id} size={36} />
        ) : kind === 'effect' ? (
          <Effect look={id} bright />
        ) : (
          <PersonName id={session.userId} size="heading" />
        )}
      </View>
    </Worn>
  );
}
