import { useQueries, useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import {
  addWatchTitle,
  type MemberCardGroup,
  type MyProfile,
  type PersonalEpisodeMode,
  saveMyEpisodeNotices,
} from '@/api/generated';
import { type Suggestion, suggestions, titleKey } from '@/people/watch';
import { useChange, useGroupChange } from '../changes';
import { Poster } from '../group/Games';
import { statuses, Watchlist } from '../group/Watchlist';
import { Choice } from '../pickers';
import { useServer, useText } from '../server';
import { Button, Card, Section, Txt } from '../ui';

const modes = ['bell', 'dmAndBell', 'off'] as const;

/** One's own list, the same on every server, and what one's groups watch. */
export function MyWatchlist({ mine, groups }: { mine: MyProfile; groups: MemberCardGroup[] }) {
  const t = useText();
  const { server, session, queries } = useServer();
  const { data: own } = useQuery(queries.watchlist(mine.watchlistId));
  const lists = useQueries({
    queries: groups.map((group) => queries.watchlist(group.id)),
    combine: (results) =>
      results.map(({ data }, index) => ({ group: groups[index]?.name ?? '', titles: data?.titles ?? [] })),
  });
  const others = own ? suggestions(own.titles, lists) : [];
  const save = useChange<PersonalEpisodeMode>({
    parts: [['profiles']],
    send: (mode) => saveMyEpisodeNotices({ path: { guildId: server.id }, body: { mode }, throwOnError: true }),
    done: () => t('Plan_Saved'),
    show: (episodeNotices, set) =>
      set(queries.profile(session.userId), (page) => ({
        ...page,
        mine: page.mine && { ...page.mine, episodeNotices },
      })),
  });
  return (
    <>
      <Txt tone="muted">{t('Prof_WatchLead')}</Txt>
      <Watchlist groupId={mine.watchlistId} />
      {others.length > 0 && <Txt size="heading">{t('Prof_GroupsWatch')}</Txt>}
      {others.map((item) => (
        <Offer key={titleKey(item.title)} list={mine.watchlistId} item={item} />
      ))}
      <Section title={t('Note_Episodes')}>
        <Txt size="small" tone="muted">
          {t('Prof_EpisodesHint')}
        </Txt>
        {modes.map((mode) => (
          <Choice
            key={mode}
            label={t(`Prof_Episodes_${mode}`)}
            selected={mine.episodeNotices === mode}
            onPress={() => save.mutate(mode)}
          />
        ))}
      </Section>
    </>
  );
}

function Offer({ list, item: { title, groups } }: { list: string; item: Suggestion }) {
  const t = useText();
  const { server } = useServer();
  const add = useGroupChange({
    send: () =>
      addWatchTitle({
        path: { guildId: server.id, groupId: list },
        body: {
          kind: title.kind,
          source: title.source,
          externalId: title.externalId,
          url: title.source ? null : title.url,
          title: title.title,
        },
        throwOnError: true,
      }),
    done: () => t('Watch_DoneAdded'),
  });
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
      <Poster url={title.imageUrl} />
      <View style={{ flex: 1 }}>
        <Txt bold>{title.title}</Txt>
        <Txt size="small" tone="subtle">
          {`${groups.join(', ')} · ${t(statuses[title.status]).toLocaleLowerCase()}`}
        </Txt>
      </View>
      <Button busy={add.isPending} onPress={() => add.mutate()}>
        {t('Grp_Add')}
      </Button>
    </Card>
  );
}
