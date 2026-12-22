import { useQueries, useQuery } from '@tanstack/react-query';
import {
  addWatchTitle,
  type MemberCardGroup,
  type MyProfile,
  type PersonalEpisodeMode,
  saveMyEpisodeNotices,
  type WatchTitle,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { Block, useGroupChange } from '@/groups/parts';
import { statuses, WatchlistTab } from '@/groups/WatchlistTab';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { type Suggestion, suggestions, titleKey } from './watch';

const modes = ['bell', 'dmAndBell', 'off'] as const;

/** One's own list, the same on every server, and what one's groups watch. */
export function MyWatchlist({ mine, groups }: { mine: MyProfile; groups: MemberCardGroup[] }) {
  const t = useText();
  const { queries } = useServer();
  const { data: own } = useQuery(queries.watchlist(mine.watchlistId));
  const lists = useQueries({
    queries: groups.map((group) => queries.watchlist(group.id)),
    combine: (results) =>
      results.map(({ data }, index) => ({ group: groups[index]?.name ?? '', titles: data?.titles ?? [] })),
  });
  const where = (title: WatchTitle) =>
    title.status === 'watching' && title.kind !== 'film'
      ? t('Prof_At', title.season, title.episode)
      : t(statuses[title.status]).toLocaleLowerCase();
  const notes = (title: WatchTitle) =>
    lists
      .flatMap(({ group, titles }) =>
        titles.filter((other) => titleKey(other) === titleKey(title)).map((other) => `${group}: ${where(other)}`),
      )
      .join(' · ');
  const others = own ? suggestions(own.titles, lists) : [];
  return (
    <div className="space-y-6">
      <div>
        <p className="mb-4 max-w-prose text-text-muted">{t('Prof_WatchLead')}</p>
        <WatchlistTab group={{ id: mine.watchlistId }} notes={notes} />
      </div>
      {others.length > 0 && (
        <section>
          <h2 className="mb-3 text-heading font-semibold">{t('Prof_GroupsWatch')}</h2>
          <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]">
            {others.map((item) => (
              <li key={titleKey(item.title)}>
                <Offer list={mine.watchlistId} item={item} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <Notices mode={mine.episodeNotices} />
    </div>
  );
}

function Offer({ list, item: { title, groups } }: { list: string; item: Suggestion }) {
  const t = useText();
  const { server, format } = useServer();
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
    done: 'Watch_DoneAdded',
  });
  return (
    <Card className="flex items-center gap-3 p-3">
      <span className="grid h-16 w-11 shrink-0 place-items-center overflow-hidden rounded-[3px] bg-surface-2 text-text-subtle">
        {title.imageUrl ? (
          <img src={title.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          title.title[0]
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere">{title.title}</span>
        <span className="block text-small text-text-subtle">
          {format.list(groups)} · {t(statuses[title.status]).toLocaleLowerCase()}
        </span>
      </span>
      <Button aria-label={`${t('Grp_Add')}: ${title.title}`} disabled={add.isPending} onClick={() => add.mutate()}>
        <Icon name="plus" />
        {t('Grp_Add')}
      </Button>
    </Card>
  );
}

function Notices({ mode }: { mode: PersonalEpisodeMode }) {
  const t = useText();
  const { server, session, queries } = useServer();
  const save = useChange<PersonalEpisodeMode>({
    send: (mode) => saveMyEpisodeNotices({ path: { guildId: server.id }, body: { mode }, throwOnError: true }),
    done: 'Plan_Saved',
    show: (episodeNotices, set) =>
      set(queries.profile(session.userId), (page) => ({
        ...page,
        mine: page.mine && { ...page.mine, episodeNotices },
      })),
    refresh: [['profiles']],
  });
  return (
    <Block title={t('Note_Episodes')}>
      <Field label={t('Prof_EpisodesHow')} hint={t('Prof_EpisodesHint')} className="max-w-md">
        <select
          value={mode}
          onChange={(event) => save.mutate(event.target.value as PersonalEpisodeMode)}
          className={inputClass}
        >
          {modes.map((value) => (
            <option key={value} value={value}>
              {t(`Prof_Episodes_${value}`)}
            </option>
          ))}
        </select>
      </Field>
    </Block>
  );
}
