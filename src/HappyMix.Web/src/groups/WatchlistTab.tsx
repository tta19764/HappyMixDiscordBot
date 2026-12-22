import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  addWatchTitle,
  type GroupPage as Group,
  type GroupWatchlist,
  removeWatchTitle,
  updateWatchTitle,
  type WatchStatus,
  type WatchTitle,
  type WatchTitleChange,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Bar, Button, Card, IconButton } from '@/components/ui';
import type { TextKey } from '@/lib/i18n';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { useGroupChange } from './parts';

export const statuses: Record<WatchStatus, TextKey> = {
  watching: 'Watch_Watching',
  planned: 'Watch_Planned',
  watched: 'Watch_Watched',
  dropped: 'Watch_Dropped',
};
const kindNames: Record<string, TextKey> = { series: 'Start_Series', anime: 'Start_Anime', film: 'Watch_Film' };

const unchanged: WatchTitleChange = {
  status: null,
  season: null,
  episode: null,
  stoppedAt: null,
  next: false,
  notice: null,
};

/** The one next thing to do with a title. */
export function nextStep(title: Pick<WatchTitle, 'status' | 'kind' | 'episode' | 'season' | 'seasons'>) {
  if (title.status === 'planned' || title.status === 'dropped') return 'start';
  if (title.status === 'watched') return undefined;
  if (title.kind === 'film') return 'film';
  const season = title.seasons.find((item) => item.number === title.season);
  const last = title.seasons.every((item) => item.number <= title.season);
  return season && last && title.episode >= season.episodes ? 'last' : 'episode';
}

/** A group's list, or one's own: that one says for each title what is known about it elsewhere. */
type Notes = (title: WatchTitle) => string | undefined;

export function WatchlistTab({ group, notes }: { group: Pick<Group, 'id'>; notes?: Notes }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.watchlist(group.id))} skeleton="h-96">
      {(list) => <Watchlist group={group} list={list} notes={notes} />}
    </Loaded>
  );
}

function Watchlist({
  group,
  list,
  notes,
}: {
  group: Pick<Group, 'id'>;
  list: GroupWatchlist;
  notes: Notes | undefined;
}) {
  const t = useText();
  const of = (status: WatchStatus) => list.titles.filter((title) => title.status === status);
  const [view, setView] = useState<WatchStatus | 'all'>(
    of('watching').length > 0 ? 'watching' : of('planned').length > 0 ? 'planned' : 'all',
  );
  const [adding, setAdding] = useState(false);
  const shown = view === 'all' ? list.titles : of(view);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ev_Show')}
          value={view}
          onChange={setView}
          options={(['watching', 'planned', 'watched', 'all'] as const).map((value) => ({
            value,
            label: t(value === 'all' ? 'Ev_All' : statuses[value]),
          }))}
        />
        {list.canManage && (
          <Button variant="primary" onClick={() => setAdding(true)} className="ml-auto">
            <Icon name="plus" />
            {t('Watch_Add')}
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <Empty title={t('Watch_NoneTitle')} body={t(notes ? 'Prof_WatchNone' : 'Watch_NoneBody')} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]">
          {shown.map((title) => (
            <li key={title.id} className="page-in flex min-w-0">
              <Title group={group} title={title} canManage={list.canManage} notes={notes} />
            </li>
          ))}
        </ul>
      )}
      <AddTitle
        group={group}
        films={list.supportsFilms}
        open={adding}
        close={() => setAdding(false)}
        onAdded={() => setView('planned')}
      />
    </>
  );
}

function Title({
  group,
  title,
  canManage,
  notes,
}: {
  group: Pick<Group, 'id'>;
  title: WatchTitle;
  canManage: boolean;
  notes: Notes | undefined;
}) {
  const t = useText();
  const { server, person } = useServer();
  const [editing, setEditing] = useState(false);
  const path = { guildId: server.id, groupId: group.id, titleId: title.id };
  const step = nextStep(title);
  const update = useGroupChange<WatchTitleChange>({
    send: (body) => updateWatchTitle({ path, body, throwOnError: true }),
    done: (body) =>
      body.next
        ? step === 'episode'
          ? t('Watch_DoneEpisode', title.title, title.episode)
          : t('Watch_DoneAll', title.title)
        : t('Watch_DoneStart', title.title),
    undo: () => () =>
      updateWatchTitle({
        path,
        body: {
          ...unchanged,
          status: title.status,
          season: title.season,
          episode: title.episode,
          stoppedAt: title.stoppedAt ?? '',
        },
        throwOnError: true,
      }),
  });
  const season = title.seasons.find((item) => item.number === title.season);
  const facts = [
    kindNames[title.kind] && t(kindNames[title.kind] as TextKey),
    title.year,
    title.rating && `★ ${title.rating.toFixed(1)}`,
  ].filter(Boolean);
  return (
    <Card className="flex w-full flex-col p-4">
      <div className="flex flex-1 items-start gap-4">
        <span className="grid h-28 w-19 shrink-0 place-items-center overflow-hidden rounded-control bg-surface-2 text-2xl text-text-subtle">
          {title.imageUrl ? (
            <img src={title.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            title.title[0]
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold wrap-anywhere">
            {title.url ? (
              <a href={title.url} target="_blank" rel="noreferrer" className="hover:underline">
                {title.title}
              </a>
            ) : (
              title.title
            )}
          </h3>
          <p className="text-small text-text-subtle">{facts.join(' · ')}</p>
          {title.status === 'watching' && title.kind !== 'film' && (
            <>
              <p className="mt-2 text-small">
                {t('Watch_Next', title.season, title.episode)}
                {season && <span className="text-text-subtle"> {t('Watch_Of', season.episodes)}</span>}
              </p>
              {title.stoppedAt && <p className="text-small text-warn">{t('Watch_StoppedAt', title.stoppedAt)}</p>}
              {title.total && title.done !== null && (
                <div className="mt-2 space-y-1">
                  <Bar value={title.done / title.total} tone="good" />
                  <p className="text-caption text-text-subtle">{t('Watch_Seen', title.done, title.total)}</p>
                </div>
              )}
            </>
          )}
          {title.status !== 'watching' && title.summary && (
            <p className="mt-2 line-clamp-3 text-small text-text-muted">{title.summary}</p>
          )}
          <p className="mt-2 text-caption text-text-subtle empty:hidden">
            {notes ? notes(title) : t('Watch_AddedBy', person(title.addedBy).name)}
          </p>
        </div>
        {canManage && (
          <IconButton
            label={t('Watch_Edit', title.title)}
            className="-mt-1 -mr-1 border-transparent"
            onClick={() => setEditing(true)}
          >
            <Icon name="pencil" />
          </IconButton>
        )}
      </div>
      {canManage && step && (
        <Button
          className="mt-4 w-full"
          disabled={update.isPending}
          onClick={() =>
            update.mutate(step === 'start' ? { ...unchanged, status: 'watching' } : { ...unchanged, next: true })
          }
        >
          <Icon name={step === 'start' ? 'play' : 'check'} />
          {step === 'episode'
            ? t('Watch_MarkEpisode', title.episode)
            : t(step === 'start' ? 'Watch_Start' : step === 'film' ? 'Watch_MarkFilm' : 'Watch_MarkLast')}
        </Button>
      )}
      <EditTitle group={group} title={title} open={editing} close={() => setEditing(false)} />
    </Card>
  );
}

function EditTitle({
  group,
  title,
  open,
  close,
}: {
  group: Pick<Group, 'id'>;
  title: WatchTitle;
  open: boolean;
  close: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()} title={title.title}>
      {/* The form starts from what is saved each time it opens. */}
      <EditForm group={group} title={title} close={close} />
    </Sheet>
  );
}

function EditForm({ group, title, close }: { group: Pick<Group, 'id'>; title: WatchTitle; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [status, setStatus] = useState(title.status);
  const [season, setSeason] = useState(title.season);
  const [episode, setEpisode] = useState(title.episode);
  const [stoppedAt, setStoppedAt] = useState(title.stoppedAt ?? '');
  const [delay, setDelay] = useState(title.noticeOff ? 'off' : String(title.noticeDelay));
  const [at, setAt] = useState(title.noticeAt ?? '');
  const path = { guildId: server.id, groupId: group.id, titleId: title.id };
  const isFilm = title.kind === 'film';
  const save = useGroupChange({
    send: () =>
      updateWatchTitle({
        path,
        body: {
          status,
          season: isFilm ? null : season,
          episode: isFilm ? null : episode,
          stoppedAt: stoppedAt.trim(),
          next: false,
          notice: title.canNotify
            ? { off: delay === 'off', delay: delay === 'off' ? title.noticeDelay : Number(delay), at: at || null }
            : null,
        },
        throwOnError: true,
      }),
    done: 'Plan_Saved',
    after: close,
  });
  const remove = useGroupChange({
    send: () => removeWatchTitle({ path, throwOnError: true }),
    done: () => t('Grp_DoneGameRemoved', title.title),
    after: close,
  });
  const seasons = title.seasons.length > 0 ? title.seasons.map((item) => item.number) : undefined;
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <Field label={t('Watch_Status')}>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value as WatchStatus)}
          className={inputClass}
        >
          {Object.entries(statuses).map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {!isFilm && (
          <>
            <Field label={t('Watch_Season')}>
              {seasons ? (
                <select
                  value={season}
                  onChange={(event) => setSeason(Number(event.target.value))}
                  className={inputClass}
                >
                  {[...new Set([...seasons, season])].map((number) => (
                    <option key={number}>{number}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={1}
                  value={season}
                  onChange={(event) => setSeason(Number(event.target.value))}
                  className={inputClass}
                />
              )}
            </Field>
            <Field label={t('Watch_NextEpisode')}>
              <input
                type="number"
                min={1}
                value={episode}
                onChange={(event) => setEpisode(Number(event.target.value))}
                className={inputClass}
              />
            </Field>
          </>
        )}
        <Field label={t('Watch_Stopped')} className="col-span-2">
          <input
            value={stoppedAt}
            onChange={(event) => setStoppedAt(event.target.value)}
            maxLength={20}
            placeholder="12:40"
            className={inputClass}
          />
        </Field>
      </div>
      {title.canNotify && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Watch_Notice')}>
            <select value={delay} onChange={(event) => setDelay(event.target.value)} className={inputClass}>
              <option value="0">{t('Watch_SameDay')}</option>
              {[...new Set([1, 2, 3, 7, title.noticeDelay])]
                .filter((days) => days > 0)
                .toSorted((a, b) => a - b)
                .map((days) => (
                  <option key={days} value={days}>
                    {t.count('Watch_DaysLater', days)}
                  </option>
                ))}
              <option value="off">{t('Watch_Never')}</option>
            </select>
          </Field>
          <Field label={t('Watch_NoticeAt')} hint={t('Watch_NoticeAtHint')}>
            <input
              type="time"
              value={at}
              disabled={delay === 'off'}
              onChange={(event) => setAt(event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
      )}
      <div className="flex gap-2 border-t border-border pt-4">
        <Button type="submit" variant="primary" className="flex-1" disabled={save.isPending}>
          {t('Plan_Save')}
        </Button>
        <Button className="text-danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
          {t('Watch_Remove')}
        </Button>
      </div>
    </form>
  );
}

function AddTitle({
  group,
  films,
  open,
  close,
  onAdded,
}: {
  group: Pick<Group, 'id'>;
  films: boolean;
  open: boolean;
  close: () => void;
  onAdded: () => void;
}) {
  const t = useText();
  const { server, queries } = useServer();
  const [kind, setKind] = useState<'series' | 'anime' | 'film'>('series');
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 300);
  const isLink = /^https?:\/\//.test(search);
  const { data: found, isFetching } = useQuery({
    ...queries.media(kind, search),
    enabled: open && search.length > 1 && !isLink,
  });
  const add = useGroupChange<{ title: string; source?: string; externalId?: string }>({
    send: ({ title, source, externalId }) =>
      addWatchTitle({
        path: { guildId: server.id, groupId: group.id },
        body: {
          kind,
          source: source ?? null,
          externalId: externalId ?? null,
          url: isLink && !source ? title : null,
          title: isLink && !source ? null : title,
        },
        throwOnError: true,
      }),
    done: 'Watch_DoneAdded',
    after: () => {
      setText('');
      close();
      onAdded();
    },
  });
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()} title={t('Watch_Add')}>
      <Segments
        label={t('Start_Kind')}
        fill
        value={kind}
        onChange={setKind}
        className="mb-3"
        options={[
          { value: 'series', label: t('Start_Series') },
          { value: 'anime', label: t('Start_Anime') },
          ...(films ? [{ value: 'film' as const, label: t('Start_Film') }] : []),
        ]}
      />
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('Watch_Find')}
        placeholder={t('Watch_Find')}
        className={inputClass}
      />
      <ul className="mt-3 divide-y divide-border" aria-busy={isFetching}>
        {found?.map((item) => (
          <li key={`${item.source}-${item.externalId}`} className="flex min-h-14 items-center gap-3 py-2">
            <span className="h-14 w-10 shrink-0 overflow-hidden rounded-[3px] bg-surface-2">
              {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" className="size-full object-cover" />}
            </span>
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">
              {item.title} {item.year && <span className="text-text-subtle">{item.year}</span>}
            </span>
            <Button
              aria-label={`${t('Grp_Add')}: ${item.title}`}
              disabled={add.isPending}
              onClick={() => add.mutate(item)}
            >
              {t('Grp_Add')}
            </Button>
          </li>
        ))}
      </ul>
      {search && (
        <Button className="mt-3 w-full" disabled={add.isPending} onClick={() => add.mutate({ title: search })}>
          <Icon name="plus" />
          <span className="truncate">{isLink ? t('Watch_AddLink') : t('Grp_AddAs', search)}</span>
        </Button>
      )}
    </Sheet>
  );
}
