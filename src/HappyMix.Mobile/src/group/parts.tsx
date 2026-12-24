import { Image } from 'expo-image';
import { View } from 'react-native';
import { askToJoinGroup, type GroupCard, type GroupPage, takeBackGroupRequest } from '@/api/generated';
import { groupCover, groupImage } from '@/groups/rules';
import { useGroupChange } from '../changes';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { colorOf, useColors } from '../theme';
import { Badge, Button, Picture, useSource } from '../ui';

type Shown = Pick<GroupCard, 'id' | 'name' | 'imageAt' | 'backgroundAt'>;

export function GroupTile({ group, size = 44 }: { group: Pick<Shown, 'id' | 'name' | 'imageAt'>; size?: number }) {
  const { server } = useServer();
  return <Picture id={group.id} name={group.name} url={groupImage(server.id, group)} size={size} square />;
}

/** The wide picture on top, or a strip of the group's colour. */
export function Cover({ group, height }: { group: Shown; height: number }) {
  const colors = useColors();
  const { server } = useServer();
  const source = useSource(groupCover(server.id, group));
  return source ? (
    <Image source={source} style={{ height }} contentFit="cover" accessible={false} />
  ) : (
    <View style={{ height: 6, backgroundColor: colorOf(colors, group.id) }} />
  );
}

/** Built-in tags are kept in English and shown in the reader's language. */
export function Tags({ tags }: { tags: string[] }) {
  const t = useText();
  if (tags.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {tags.map((tag) => (
        <Badge key={tag}>
          {['games', 'series', 'films', 'anime'].includes(tag) ? t(`Tag_${tag}` as TextKey) : tag}
        </Badge>
      ))}
    </View>
  );
}

/** Asking to get into a group and taking that back; each undoes the other. */
export function JoinButton({ group }: { group: Pick<GroupPage, 'id' | 'relation' | 'open'> }) {
  const t = useText();
  const { server } = useServer();
  const options = { path: { guildId: server.id, groupId: group.id }, throwOnError: true } as const;
  const asked = group.relation === 'requested';
  const change = useGroupChange<boolean>({
    send: (ask) => (ask ? askToJoinGroup(options) : takeBackGroupRequest(options)),
    done: (ask) => t(ask ? 'Grp_DoneAsked' : 'Grp_DoneTakenBack'),
    undo: (ask) => () => (ask ? takeBackGroupRequest(options) : askToJoinGroup(options)),
  });
  if (!asked && !group.open) return <Badge>{t('Grp_ByInvitation')}</Badge>;
  return (
    <Button kind={asked ? 'plain' : 'primary'} busy={change.isPending} onPress={() => change.mutate(!asked)}>
      {t(asked ? 'Grp_TakeBackRequest' : 'Grp_AskToJoin')}
    </Button>
  );
}
