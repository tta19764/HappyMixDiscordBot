import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PageHead, Tabs } from '@/admin/parts';
import { type ClipGame, type ClipItem, type ClipPage, type ClipView, scanClips } from '@/api/generated';
import type { ClipSearch } from '@/clips/choice';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { GamePicture } from '@/games/GamePicture';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { Empty, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { ClipViewer } from './ClipViewer';
import {
  type ClipChoice,
  clock,
  isNarrowed,
  type Period,
  periodOf,
  periods,
  readChoice,
  searchOf,
  startOf,
  viewOf,
  views,
} from './choice';
import { ClipMenu, Favorites } from './parts';

const labels: Record<ClipView, TextKey> = {
  all: 'Clips_All',
  favorites: 'Clp_Favorites',
  mine: 'Clp_MyClips',
  myFavorites: 'Clp_MyFavorites',
};
const allViews = Object.keys(views) as ClipView[];

/** Outplayed clips from the server's channels: watched here, kept as favorites and shared again. */
export function ClipsPage({ tab, choice }: { tab: string | undefined; choice: ClipChoice }) {
  const t = useText();
  const { server, queries } = useServer();
  const navigate = useNavigate();
  const view = viewOf(tab);
  const search = searchOf(view, choice);
  const query = useInfiniteQuery(queries.clipList(search));
  const [first] = query.data?.pages ?? [];
  const clips = query.data?.pages.flatMap((page) => page.clips) ?? [];
  const change = (next: ClipChoice, replace = true) =>
    void navigate({
      to: '/servers/$serverId/clips/{-$tab}',
      params: { serverId: server.id, tab: views[view] },
      search: readChoice({ ...next }),
      replace,
      resetScroll: false,
    });
  const show = (clip: string | undefined) => change({ ...choice, clip }, Boolean(choice.clip));
  return (
    <>
      <PageHead
        title={t('Clips_Title')}
        lead={t('Clp_Lead')}
        aside={server.administrator && first && <Scan running={first.scanning} />}
      />
      <Tabs
        label={t('Clips_Title')}
        page="clips"
        open={views[view]}
        items={allViews.map((key) => ({ key: views[key], label: t(labels[key]) }))}
      />
      {first && (first.games.length > 0 || isNarrowed(choice)) && (
        <Filters page={first} view={view} choice={choice} change={change} />
      )}
      <Loaded query={query} skeleton="h-120">
        {() =>
          clips.length === 0 ? (
            <Empty
              title={t(isNarrowed(choice) ? 'Clp_NoMatch' : `Clp_Empty_${view}`)}
              body={isNarrowed(choice) ? undefined : t(`Clp_EmptyBody_${view}`)}
            >
              {isNarrowed(choice) && <Button onClick={() => change({})}>{t('Clp_Clear')}</Button>}
            </Empty>
          ) : (
            <div className={cn('transition-opacity duration-180', query.isPlaceholderData && 'opacity-60')}>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] md:gap-4">
                {clips.map((clip) => (
                  <li key={clip.id} className="flex min-w-0">
                    <ClipCard clip={clip} search={search} open={() => show(clip.id)} />
                  </li>
                ))}
              </ul>
              {query.hasNextPage && (
                <Button
                  className="mt-4 w-full"
                  busy={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  {t('Mg_More')}
                </Button>
              )}
            </div>
          )
        }
      </Loaded>
      {choice.clip && !query.isPending && <ClipViewer id={choice.clip} list={clips} search={search} show={show} />}
    </>
  );
}

function Scan({ running }: { running: boolean }) {
  const t = useText();
  const { server } = useServer();
  const scan = useChange<void>({
    refresh: [['clips', 'list']],
    send: () => scanClips({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Clp_ScanStarted',
  });
  return (
    <Button disabled={running || scan.isPending} title={t('Clp_ScanHint')} onClick={() => scan.mutate()}>
      <Icon name="refresh" className={cn(running && 'motion-safe:animate-spin')} />
      {t(running ? 'Clp_Scanning' : 'Clp_Scan')}
    </Button>
  );
}

function Filters({
  page,
  view,
  choice,
  change,
}: {
  page: ClipPage;
  view: ClipView;
  choice: ClipChoice;
  change: (next: ClipChoice) => void;
}) {
  const t = useText();
  const { person, format } = useServer();
  const today = format.dateOf(new Date());
  const [custom, setCustom] = useState(false);
  const period = custom ? 'days' : periodOf(choice, today);
  const pickPeriod = (next: Period) => {
    setCustom(next === 'days');
    if (next === 'days') return;
    change({ ...choice, to: undefined, from: next === 'any' ? undefined : startOf(next, today) });
  };
  const authors = page.authors
    .map(({ userId, count }) => ({ userId, count, name: person(userId).name }))
    .sort((one, other) => one.name.localeCompare(other.name));
  const select = cn(inputClass, 'md:w-auto md:max-w-60');
  return (
    <Card className="mb-5 space-y-4 p-4">
      {page.games.length > 1 || choice.game ? (
        <Games games={page.games} chosen={choice.game} choose={(game) => change({ ...choice, game })} />
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:flex md:flex-wrap md:items-center">
        {view !== 'mine' && (
          <select
            value={choice.by ?? ''}
            onChange={(event) => change({ ...choice, by: event.target.value || undefined })}
            aria-label={t('Clp_By')}
            className={select}
          >
            <option value="">{t('Clp_Anyone')}</option>
            {choice.by && !authors.some(({ userId }) => userId === choice.by) && (
              <option value={choice.by}>{person(choice.by).name}</option>
            )}
            {authors.map(({ userId, name, count }) => (
              <option key={userId} value={userId}>
                {name} ({format.number(count)})
              </option>
            ))}
          </select>
        )}
        <select
          value={period}
          onChange={(event) => pickPeriod(event.target.value as Period)}
          aria-label={t('Clp_When')}
          className={select}
        >
          {(['any', ...(Object.keys(periods) as (keyof typeof periods)[]), 'days'] as const).map((value) => (
            <option key={value} value={value}>
              {t(`Clp_When_${value}`)}
            </option>
          ))}
        </select>
        <select
          value={choice.oldest ? 'oldest' : 'newest'}
          onChange={(event) => change({ ...choice, oldest: event.target.value === 'oldest' ? 1 : undefined })}
          aria-label={t('Mg_Sort')}
          className={select}
        >
          <option value="newest">{t('Clp_Newest')}</option>
          <option value="oldest">{t('Clp_Oldest')}</option>
        </select>
        <p className="self-center text-small text-text-muted max-md:text-right md:ml-auto" aria-live="polite">
          {t.count('Clp_Count', page.total)}
        </p>
      </div>
      {period === 'days' && (
        <div className="grid grid-cols-2 gap-3 md:max-w-md">
          {(['from', 'to'] as const).map((end) => (
            <label key={end} className="min-w-0 text-small font-medium">
              <span className="mb-1.5 block">{t(end === 'from' ? 'Clp_From' : 'Clp_To')}</span>
              <input
                type="date"
                value={choice[end] ?? ''}
                max={today}
                onChange={(event) => change({ ...choice, [end]: event.target.value || undefined })}
                className={inputClass}
              />
            </label>
          ))}
        </div>
      )}
    </Card>
  );
}

function Games({
  games,
  chosen,
  choose,
}: {
  games: ClipGame[];
  chosen: string | undefined;
  choose: (game: string | undefined) => void;
}) {
  const t = useText();
  const { format } = useServer();
  return (
    <fieldset aria-label={t('Clp_Games')} className="min-w-0">
      <div className="no-scrollbar flex gap-2 overflow-x-auto md:grid md:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
        {games.map((game) => (
          <button
            key={game.game}
            type="button"
            aria-pressed={chosen === game.game}
            onClick={() => choose(chosen === game.game ? undefined : game.game)}
            className="flex min-h-12 shrink-0 items-center gap-2.5 rounded-control border border-border-strong p-1.5 pr-3 text-left text-small font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:bg-surface-2 max-md:max-w-60"
          >
            <GamePicture url={game.imageUrl ?? null} className="w-18 rounded-[3px]" />
            <span className="min-w-0 flex-1 truncate">{game.name}</span>
            <span className="font-normal text-text-subtle tabular-nums">{format.number(game.count)}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ClipCard({ clip, search, open }: { clip: ClipItem; search: ClipSearch; open: () => void }) {
  const t = useText();
  const { person, format } = useServer();
  const { name, avatarUrl } = person(clip.authorId);
  const [failed, setFailed] = useState(false);
  const picture = failed ? null : (clip.imageUrl ?? clip.gameImageUrl);
  return (
    <Card className="flex w-full flex-col overflow-hidden transition-colors duration-120 hover:border-border-hover">
      <button
        type="button"
        onClick={open}
        aria-label={t('Clips_Open', clip.gameName, name)}
        className="icon-host relative block aspect-video w-full cursor-pointer overflow-hidden bg-surface-2"
      >
        {!picture && <Icon name="games" className="absolute top-3 left-3 size-6 text-text-subtle" />}
        {picture && (
          <img
            src={picture}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className={cn(
              'absolute inset-0 size-full object-cover',
              // The game's own picture only stands in for a missing one.
              !clip.imageUrl && 'opacity-60',
            )}
          />
        )}
        <span className="absolute inset-0 m-auto grid size-12 place-items-center rounded-full border border-white/30 bg-black/60 text-white">
          <Icon name="play" />
        </span>
        {clip.lengthSeconds !== null && (
          <span className="absolute right-2 bottom-2 rounded-[3px] bg-black/70 px-1.5 py-0.5 text-caption text-white tabular-nums">
            {clock(clip.lengthSeconds)}
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="flex items-center gap-2">
          <PersonButton id={clip.authorId} className="flex min-w-0 flex-1 items-center gap-2.5 hover:bg-hover">
            <Avatar id={clip.authorId} name={name} url={avatarUrl} className="size-9" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{clip.gameName}</span>
              <PersonName id={clip.authorId} className="text-small text-text-subtle">
                {format.ago(clip.postedAt)}
              </PersonName>
            </span>
          </PersonButton>
          <ClipMenu clip={clip} />
        </div>
        <Favorites clip={clip} search={search} />
      </div>
    </Card>
  );
}
