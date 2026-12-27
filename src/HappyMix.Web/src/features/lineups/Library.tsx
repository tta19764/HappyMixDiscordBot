import { Dialog } from '@base-ui/react/dialog';
import { useState } from 'react';
import {
  type Lineup,
  type LineupMap,
  type LineupsPage,
  removeLineup,
  type UtilityKind,
  type UtilitySide,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { type Action, ActionMenu, Block, Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { kindLooks, utilityKinds } from '../names';
import { InVideoList } from './InVideoList';
import { LineupSheet } from './LineupSheet';
import { AllShapes, MapBoard, MapShape, Throw } from './MapBoard';
import { inVideo, spotAt } from './shapes';

export const refresh = [['lineups']];

const same = (one: string | null, other: string | null | undefined) =>
  one !== null && other != null && one.toLocaleLowerCase() === other.toLocaleLowerCase();

/** Press a spot on the map to see what is thrown there. */
export function Library({ page, map, start }: { page: LineupsPage; map: LineupMap; start?: string | undefined }) {
  const t = useText();
  const { server } = useServer();
  const [side, setSide] = useState<UtilitySide | 'any'>('any');
  const [kind, setKind] = useState<UtilityKind | 'any'>('any');
  const [spot, setSpot] = useState(start);
  const [pointed, setPointed] = useState<Lineup>();
  const [playing, setPlaying] = useState<Lineup>();
  const [editing, setEditing] = useState<{ lineup?: Lineup; from?: Lineup; landing?: string }>();
  const [removing, setRemoving] = useState<Lineup>();
  const remove = useChange<Lineup>({
    refresh,
    send: ({ id }) => removeLineup({ path: { guildId: server.id, id }, throwOnError: true }),
    done: 'Ln_Removed',
    after: () => setRemoving(undefined),
  });
  const here = page.lineups.filter((lineup) => lineup.map === map.id);
  const label = (name: string | null) => map.positions.find((position) => same(name, position.name))?.label ?? name;
  const shape = (name: string | null) => map.positions.find((position) => same(name, position.name))?.shape ?? [];
  const sorted = here
    .filter(
      (lineup) => lineup.side && (side === 'any' || lineup.side === side) && (kind === 'any' || lineup.kind === kind),
    )
    .toSorted((one, other) => (label(one.landing) ?? '').localeCompare(label(other.landing) ?? ''));
  const waiting = here.filter((lineup) => !lineup.side);
  const elsewhere = page.lineups.filter((lineup) => !lineup.side && lineup.map !== map.id).length;
  const landings = [...new Map(sorted.map(({ landing }) => [landing?.toLocaleLowerCase(), landing])).values()].map(
    (landing) => ({
      name: landing ?? '',
      shape: shape(landing),
      count: sorted.filter((lineup) => same(lineup.landing, landing)).length,
    }),
  );
  const shown = spot ? sorted.filter((lineup) => same(lineup.landing, spot)) : sorted;
  const thrown = spot ? sorted.filter((lineup) => same(lineup.throwFrom, spot)) : [];
  const loose = map.imageUrl ? landings.filter((item) => item.shape.length === 0) : landings;
  const toggle = (name: string) => setSpot(same(name, spot) ? undefined : name);
  const actions = (lineup: Lineup): Action[] => [
    ...(lineup.canEdit
      ? [{ label: t('Ln_Edit'), icon: 'pencil' as const, onSelect: () => setEditing({ lineup }) }]
      : []),
    ...(lineup.side
      ? [{ label: t('Ln_Another'), icon: 'plus' as const, onSelect: () => setEditing({ from: lineup }) }]
      : []),
    {
      label: t('Ln_OpenSite'),
      icon: 'external' as const,
      onSelect: () => void window.open(lineup.url, '_blank', 'noreferrer'),
    },
    ...(lineup.canRemove
      ? [{ label: t('Ln_Remove'), icon: 'bin' as const, danger: true, onSelect: () => setRemoving(lineup) }]
      : []),
  ];
  const chip = (name: string, count: number, className?: string) => (
    <button
      key={name}
      type="button"
      aria-pressed={same(name, spot)}
      onClick={() => toggle(name)}
      className={cn(
        'flex min-h-8 items-center gap-1.5 rounded-control border px-2 text-caption font-medium whitespace-nowrap transition-colors duration-120',
        className,
      )}
    >
      {label(name)}
      <b className="font-semibold">{count}</b>
    </button>
  );
  const list = (lineups: Lineup[]) => (
    <ul className="space-y-2">
      {lineups.map((lineup) => (
        <li key={lineup.id}>
          <Card
            onMouseEnter={() => setPointed(lineup)}
            onMouseLeave={() => setPointed(undefined)}
            onFocus={() => setPointed(lineup)}
            onBlur={() => setPointed(undefined)}
            className="flex items-center gap-3 p-3 transition-colors duration-120 hover:border-border-hover"
          >
            <IconButton
              label={`${t('Ln_Watch')}: ${label(lineup.landing)}`}
              onClick={() => setPlaying(lineup)}
              className="size-11 border-border-strong"
            >
              <Icon name="play" />
            </IconButton>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{label(lineup.landing)}</p>
              <p className="truncate text-small text-text-muted">
                {lineup.throwFrom ? t('Ln_FromSpot', label(lineup.throwFrom) ?? '') : t('Ln_FromUnknown')}
              </p>
              <p className="mt-1.5 flex flex-wrap gap-1.5">
                {lineup.kind && <Badge tone={kindLooks[lineup.kind][1]}>{t(kindLooks[lineup.kind][0])}</Badge>}
                <Badge>{lineup.side?.toUpperCase()}</Badge>
                {inVideo(page.lineups, lineup).length > 1 && (
                  <Badge>{t('Ln_InVideo', inVideo(page.lineups, lineup).length)}</Badge>
                )}
              </p>
            </div>
            <Menu lineup={lineup} name={label(lineup.landing)} actions={actions(lineup)} />
          </Card>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ln_Side')}
          value={side}
          options={[
            { value: 'any', label: t('Ln_AnySide') },
            { value: 't', label: 'T' },
            { value: 'ct', label: 'CT' },
          ]}
          onChange={setSide}
        />
        <Segments
          label={t('Ln_Grenade')}
          value={kind}
          options={[
            { value: 'any', label: t('Ln_AnyGrenade') },
            ...utilityKinds.map((value) => ({ value, label: t(kindLooks[value][0]) })),
          ]}
          onChange={setKind}
        />
        <Button variant="primary" className="sm:ml-auto max-sm:w-full" onClick={() => setEditing({})}>
          <Icon name="plus" />
          {t('Ln_Add')}
        </Button>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-4">
          {map.imageUrl ? (
            <MapBoard
              map={map}
              chosen={spot}
              // The spot and everywhere it is thrown from.
              focus={spot ? [spot, ...shown.map(({ throwFrom }) => throwFrom)].flatMap(shape) : undefined}
              named={map.positions}
              onPress={(point) => {
                const found = spotAt(map.positions, point);
                if (found) toggle(found.name);
              }}
              held={landings
                .filter((item) => item.shape.length > 0)
                .map((item) => ({
                  ...item,
                  label: label(item.name) ?? item.name,
                  node: chip(
                    item.name,
                    item.count,
                    'max-md:min-h-7 max-md:px-1.5 max-md:text-[0.6875rem] border-white/60 bg-black/80 text-white hover:border-white aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-black',
                  ),
                }))}
            >
              <AllShapes
                positions={map.positions}
                look={({ name }) => (landings.some((item) => same(item.name, name)) ? 'busy' : 'plain')}
              />
              <MapShape points={shape(pointed?.landing ?? spot ?? null)} look="chosen" />
              {pointed && (
                <>
                  <MapShape points={shape(pointed.throwFrom)} look="from" />
                  <Throw from={shape(pointed.throwFrom)} to={shape(pointed.landing)} />
                </>
              )}
            </MapBoard>
          ) : (
            <p className="text-text-muted">{t('Ln_NoPicture')}</p>
          )}
          {map.imageUrl && <p className="mx-auto max-w-180 text-small text-text-muted">{t('Ln_PressHint')}</p>}
          {loose.length > 0 && (
            <div>
              {map.imageUrl && <p className="mb-2 text-small text-text-muted">{t('Ln_NotDrawn')}</p>}
              <div className="flex flex-wrap gap-2">
                {loose.map((item) =>
                  chip(
                    item.name,
                    item.count,
                    'min-h-10 border-border-strong px-3 text-small hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset',
                  ),
                )}
              </div>
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <div className="flex min-h-10 items-center gap-3">
            <h2 className="min-w-0 flex-1 text-heading font-semibold">
              {spot ? label(spot) : t('Ln_AllOn', map.name)}{' '}
              <span role="status" className="font-normal text-text-subtle">
                {shown.length}
              </span>
            </h2>
            {spot && <Button onClick={() => setSpot(undefined)}>{t('Ln_ShowAll')}</Button>}
          </div>
          {shown.length === 0 ? (
            <>
              <Empty title={t('Ln_None')} body={t('Ln_NoneBody')} />
              {spot && (
                <Button className="w-full" onClick={() => setEditing({ landing: spot })}>
                  <Icon name="plus" />
                  {t('Ln_AddTo', label(spot) ?? '')}
                </Button>
              )}
            </>
          ) : (
            list(shown)
          )}
          {thrown.length > 0 && (
            <>
              <h3 className="pt-2 font-semibold">
                {t('Ln_ThrownHere')} <span className="font-normal text-text-subtle">{thrown.length}</span>
              </h3>
              {list(thrown)}
            </>
          )}
        </div>
      </div>
      {(waiting.length > 0 || elsewhere > 0) && (
        <Block title={t('Ln_Waiting', waiting.length)}>
          <p className="mb-3 text-text-muted">
            {t('Ln_WaitingBody')} {elsewhere > 0 && t('Ln_WaitingElsewhere', elsewhere)}
          </p>
          <ul className="grid auto-rows-fr gap-3 md:grid-cols-2 xl:grid-cols-3">
            {waiting.slice(0, 30).map((lineup) => (
              <Waiting
                key={lineup.id}
                lineup={lineup}
                sort={() => setEditing({ lineup })}
                watch={() => setPlaying(lineup)}
                actions={actions(lineup).slice(1)}
              />
            ))}
          </ul>
        </Block>
      )}
      <Video
        lineup={playing}
        page={page}
        title={playing?.landing ? (label(playing.landing) ?? map.name) : map.name}
        close={() => setPlaying(undefined)}
      />
      {editing && (
        <LineupSheet
          maps={page.maps}
          lineups={page.lineups}
          map={map.id}
          landing={editing.landing}
          lineup={editing.lineup}
          from={editing.from}
          close={() => setEditing(undefined)}
        />
      )}
      <Confirm
        open={removing !== undefined}
        close={() => setRemoving(undefined)}
        title={t('Ln_RemoveTitle')}
        action={t('Ln_Remove')}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      >
        <p>{t('Ln_RemoveBody')}</p>
        {removing && inVideo(page.lineups, removing).length > 1 && <p>{t('Ln_RemoveOthers')}</p>}
      </Confirm>
    </>
  );
}

function Menu({ lineup, name, actions }: { lineup: Lineup; name: string | null; actions: Action[] }) {
  const t = useText();
  return (
    <ActionMenu
      trigger={
        <IconButton label={`${t('Ln_More')}: ${name ?? lineup.url}`}>
          <Icon name="more" />
        </IconButton>
      }
      actions={actions}
    />
  );
}

/** A video from a channel, which somebody has to place. */
function Waiting({
  lineup,
  sort,
  watch,
  actions,
}: {
  lineup: Lineup;
  sort: () => void;
  watch: () => void;
  actions: Action[];
}) {
  const t = useText();
  const { person, format } = useServer();
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-card border border-border-strong p-3">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1">
          <span className="block font-medium">{lineup.provider === 'tikTok' ? 'TikTok' : 'Instagram'}</span>
          <span className="block truncate text-small text-text-subtle">
            {person(lineup.addedBy).name}, {format.ago(lineup.addedAt)}
          </span>
        </p>
        <Menu lineup={lineup} name={null} actions={actions} />
      </div>
      <div className="mt-auto grid grid-cols-2 gap-2">
        <Button onClick={watch}>
          <Icon name="play" />
          {t('Ln_Watch')}
        </Button>
        <Button variant="primary" onClick={sort}>
          {t('Ln_Sort')}
        </Button>
      </div>
      {lineup.messageUrl && (
        <a
          href={lineup.messageUrl}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-10 items-center justify-center rounded-control border border-border-strong text-small font-medium hover:border-border-hover hover:bg-hover"
        >
          {t('Ln_Message')}
        </a>
      )}
    </li>
  );
}

/** The video in its site's own player. */
function Video({
  lineup,
  page,
  title,
  close,
}: {
  lineup: Lineup | undefined;
  page: LineupsPage;
  title: string;
  close: () => void;
}) {
  const t = useText();
  const all = lineup ? inVideo(page.lineups, lineup) : [];
  return (
    <Dialog.Root open={lineup !== undefined} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/80 transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 top-1/2 z-40 mx-auto flex h-[min(56rem,100dvh)] w-full max-w-110 -translate-y-1/2 flex-col border border-border-strong bg-surface shadow-float outline-none transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0 md:h-[min(56rem,calc(100dvh-3rem))] md:rounded-card">
          <header className="flex items-center gap-2 py-2 pr-2 pl-4">
            <Dialog.Title className="min-w-0 flex-1 truncate text-heading font-semibold">{title}</Dialog.Title>
            <Dialog.Close render={<IconButton label={t('Close')} className="border-border" />}>
              <Icon name="close" />
            </Dialog.Close>
          </header>
          {lineup?.embedUrl ? (
            <iframe
              src={lineup.embedUrl}
              title={title}
              allow="fullscreen; encrypted-media"
              referrerPolicy="strict-origin-when-cross-origin"
              className="min-h-0 w-full flex-1 border-0 bg-black"
            />
          ) : (
            <p className="flex-1 p-4 text-text-muted">{t('Ln_NoPlayer')}</p>
          )}
          {all.length > 1 && (
            <div className="max-h-1/3 shrink-0 overflow-y-auto px-3 pt-3">
              <InVideoList maps={page.maps} lineups={all} />
            </div>
          )}
          {lineup && (
            <a
              href={lineup.url}
              target="_blank"
              rel="noreferrer"
              className="m-3 flex min-h-11 items-center justify-center rounded-control border border-border-strong font-medium hover:border-border-hover hover:bg-hover"
            >
              {t('Ln_OpenSite')}
            </a>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
