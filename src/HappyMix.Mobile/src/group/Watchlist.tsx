import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import {
  addWatchTitle,
  type GroupWatchlist,
  removeWatchTitle,
  updateWatchTitle,
  type WatchStatus,
  type WatchTitle,
  type WatchTitleChange,
} from '@/api/generated';
import { nextStep } from '@/groups/rules';
import { useGroupChange } from '../changes';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { Bar, Button, Card, Empty, IconButton, Input, Loaded, Segments, Sheet, Stepper, Txt } from '../ui';
import { useDebounced } from '../useDebounced';
import { Poster } from './Games';

export const statuses: Record<WatchStatus, TextKey> = {
  watching: 'Watch_Watching',
  planned: 'Watch_Planned',
  watched: 'Watch_Watched',
  dropped: 'Watch_Dropped',
};
const kinds: Record<string, TextKey> = { series: 'Start_Series', anime: 'Start_Anime', film: 'Watch_Film' };

const unchanged: WatchTitleChange = {
  status: null,
  season: null,
  episode: null,
  stoppedAt: null,
  next: false,
  notice: null,
};

export function Watchlist({ groupId }: { groupId: string }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.watchlist(groupId))}>{(list) => <Titles groupId={groupId} list={list} />}</Loaded>
  );
}

function Titles({ groupId, list }: { groupId: string; list: GroupWatchlist }) {
  const t = useText();
  const of = (status: WatchStatus) => list.titles.filter((title) => title.status === status);
  const [view, setView] = useState<WatchStatus | 'all'>(
    of('watching').length > 0 ? 'watching' : of('planned').length > 0 ? 'planned' : 'all',
  );
  const [adding, setAdding] = useState(false);
  const shown = view === 'all' ? list.titles : of(view);
  return (
    <>
      <Segments
        value={view}
        onChange={setView}
        options={(['watching', 'planned', 'watched', 'all'] as const).map((value) => ({
          value,
          label: t(value === 'all' ? 'Ev_All' : statuses[value]),
        }))}
      />
      {list.canManage && (
        <Button icon="plus" onPress={() => setAdding(true)}>
          {t('Watch_Add')}
        </Button>
      )}
      {shown.length === 0 ? (
        <Empty title={t('Watch_NoneTitle')} body={t('Watch_NoneBody')} />
      ) : (
        shown.map((title) => <Title key={title.id} groupId={groupId} title={title} canManage={list.canManage} />)
      )}
      {adding && (
        <AddTitle
          groupId={groupId}
          films={list.supportsFilms}
          close={() => setAdding(false)}
          onAdded={() => setView('planned')}
        />
      )}
    </>
  );
}

function Title({ groupId, title, canManage }: { groupId: string; title: WatchTitle; canManage: boolean }) {
  const t = useText();
  const { server, person } = useServer();
  const [editing, setEditing] = useState(false);
  const path = { guildId: server.id, groupId, titleId: title.id };
  const step = nextStep(title);
  const update = useGroupChange<WatchTitleChange>({
    send: (body) => updateWatchTitle({ path, body, throwOnError: true }),
    done: (body) =>
      !body.next
        ? t('Watch_DoneStart', title.title)
        : step === 'episode'
          ? t('Watch_DoneEpisode', title.title, title.episode)
          : t('Watch_DoneAll', title.title),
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
  const kind = kinds[title.kind];
  const season = title.seasons.find((item) => item.number === title.season);
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Poster url={title.imageUrl} height={100} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt bold>{title.title}</Txt>
          <Txt size="small" tone="subtle">
            {[kind && t(kind), title.year, title.rating && `★ ${title.rating.toFixed(1)}`].filter(Boolean).join(' · ')}
          </Txt>
          {title.status === 'watching' && title.kind !== 'film' && (
            <>
              <Txt size="small">
                {`${t('Watch_Next', title.season, title.episode)}${season ? ` ${t('Watch_Of', season.episodes)}` : ''}`}
              </Txt>
              {title.stoppedAt && (
                <Txt size="small" tone="warn">
                  {t('Watch_StoppedAt', title.stoppedAt)}
                </Txt>
              )}
              {title.total && title.done !== null ? (
                <>
                  <Bar value={title.done / title.total} good />
                  <Txt size="caption" tone="subtle">
                    {t('Watch_Seen', title.done, title.total)}
                  </Txt>
                </>
              ) : null}
            </>
          )}
          {title.status !== 'watching' && title.summary && (
            <Txt size="small" tone="muted" lines={3}>
              {title.summary}
            </Txt>
          )}
          <Txt size="caption" tone="subtle">
            {t('Watch_AddedBy', person(title.addedBy).name)}
          </Txt>
        </View>
        {canManage && (
          <IconButton icon="pencil" label={t('Watch_Edit', title.title)} onPress={() => setEditing(true)} />
        )}
      </View>
      {canManage && step && (
        <Button
          icon={step === 'start' ? 'play' : 'check'}
          busy={update.isPending}
          onPress={() =>
            update.mutate(step === 'start' ? { ...unchanged, status: 'watching' } : { ...unchanged, next: true })
          }
        >
          {step === 'episode'
            ? t('Watch_MarkEpisode', title.episode)
            : t(step === 'start' ? 'Watch_Start' : step === 'film' ? 'Watch_MarkFilm' : 'Watch_MarkLast')}
        </Button>
      )}
      {editing && <EditTitle path={path} title={title} close={() => setEditing(false)} />}
    </Card>
  );
}

/** When notices about new episodes come is set on the site. */
function EditTitle({
  path,
  title,
  close,
}: {
  path: { guildId: string; groupId: string; titleId: string };
  title: WatchTitle;
  close: () => void;
}) {
  const t = useText();
  const [status, setStatus] = useState(title.status);
  const [season, setSeason] = useState(title.season);
  const [episode, setEpisode] = useState(title.episode);
  const [stoppedAt, setStoppedAt] = useState(title.stoppedAt ?? '');
  const isFilm = title.kind === 'film';
  const save = useGroupChange({
    send: () =>
      updateWatchTitle({
        path,
        body: {
          ...unchanged,
          status,
          season: isFilm ? null : season,
          episode: isFilm ? null : episode,
          stoppedAt: stoppedAt.trim(),
        },
        throwOnError: true,
      }),
    done: () => t('Plan_Saved'),
    after: close,
  });
  const remove = useGroupChange({
    send: () => removeWatchTitle({ path, throwOnError: true }),
    done: () => t('Grp_DoneGameRemoved', title.title),
    after: close,
  });
  const lastSeason = Math.max(0, ...title.seasons.map((item) => item.number)) || Number.POSITIVE_INFINITY;
  return (
    <Sheet open close={close} title={title.title}>
      <Segments
        value={status}
        onChange={setStatus}
        options={(Object.keys(statuses) as WatchStatus[]).map((value) => ({ value, label: t(statuses[value]) }))}
      />
      {!isFilm && (
        <>
          <Stepper
            label={t('Watch_Season')}
            shown={String(season)}
            less={season > 1 ? () => setSeason(season - 1) : undefined}
            more={season < lastSeason ? () => setSeason(season + 1) : undefined}
          />
          <Stepper
            label={t('Watch_NextEpisode')}
            shown={String(episode)}
            less={episode > 1 ? () => setEpisode(episode - 1) : undefined}
            more={() => setEpisode(episode + 1)}
          />
        </>
      )}
      <Input
        label={t('Watch_Stopped')}
        value={stoppedAt}
        onChangeText={setStoppedAt}
        maxLength={20}
        placeholder="12:40"
      />
      <Button kind="primary" busy={save.isPending} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
      <Button kind="danger" busy={remove.isPending} onPress={() => remove.mutate()}>
        {t('Watch_Remove')}
      </Button>
    </Sheet>
  );
}

function AddTitle({
  groupId,
  films,
  close,
  onAdded,
}: {
  groupId: string;
  films: boolean;
  close: () => void;
  onAdded: () => void;
}) {
  const t = useText();
  const { server, queries } = useServer();
  const [kind, setKind] = useState<'series' | 'anime' | 'film'>('series');
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const isLink = /^https?:\/\//.test(search);
  const { data: found } = useQuery({ ...queries.media(kind, search), enabled: search.length > 1 && !isLink });
  const add = useGroupChange<{ title: string; source?: string; externalId?: string }>({
    send: ({ title, source, externalId }) =>
      addWatchTitle({
        path: { guildId: server.id, groupId },
        body: {
          kind,
          source: source ?? null,
          externalId: externalId ?? null,
          url: isLink && !source ? title : null,
          title: isLink && !source ? null : title,
        },
        throwOnError: true,
      }),
    done: () => t('Watch_DoneAdded'),
    after: () => {
      close();
      onAdded();
    },
  });
  return (
    <Sheet open close={close} title={t('Watch_Add')}>
      <Segments
        value={kind}
        onChange={setKind}
        options={[
          { value: 'series', label: t('Start_Series') },
          { value: 'anime', label: t('Start_Anime') },
          ...(films ? [{ value: 'film' as const, label: t('Start_Film') }] : []),
        ]}
      />
      <Input label={t('Watch_Find')} value={text} onChangeText={setText} />
      {found?.map((item) => (
        <View key={`${item.source}-${item.externalId}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Poster url={item.imageUrl} />
          <Txt style={{ flex: 1 }}>{[item.title, item.year].filter(Boolean).join(' · ')}</Txt>
          <Button disabled={add.isPending} onPress={() => add.mutate(item)}>
            {t('Grp_Add')}
          </Button>
        </View>
      ))}
      {search !== '' && (
        <Button icon="plus" busy={add.isPending} onPress={() => add.mutate({ title: search })}>
          {isLink ? t('Watch_AddLink') : t('Grp_AddAs', search)}
        </Button>
      )}
    </Sheet>
  );
}
