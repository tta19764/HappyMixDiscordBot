import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  type Lineup,
  type LineupMap,
  type LineupsPage,
  removeLineup,
  type UtilityKind,
  type UtilitySide,
} from '@/api/generated';
import { jumps } from '@/features/lineups/player';
import { clock, inVideo, spotAt } from '@/features/lineups/shapes';
import { kindLooks, utilityKinds } from '@/features/names';
import { useChange } from '../../changes';
import { visit } from '../../pictures';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { type Action, Badge, Button, Card, Confirm, Empty, IconButton, Menu, Section, Segments, Txt } from '../../ui';
import { LineupSheet } from './LineupSheet';
import { parts } from './Lineups';
import { AllShapes, MapBoard, MapShape, Throw } from './MapBoard';
import { Video } from './Video';

const same = (one: string | null, other: string | null | undefined) =>
  one !== null && other != null && one.toLocaleLowerCase() === other.toLocaleLowerCase();
const atOnce = 20;

/** Press a spot on the map to see what is thrown there. */
export function Library({ page, map, start }: { page: LineupsPage; map: LineupMap; start?: string | undefined }) {
  const t = useText();
  const colors = useColors();
  const { server, person, format } = useServer();
  const [side, setSide] = useState<UtilitySide | 'any'>('any');
  const [kind, setKind] = useState<UtilityKind | 'any'>('any');
  const [spot, setSpot] = useState(start);
  const [pointed, setPointed] = useState<Lineup>();
  const [playing, setPlaying] = useState<Lineup>();
  const [most, setMost] = useState(atOnce);
  const [editing, setEditing] = useState<{ lineup?: Lineup; from?: Lineup; landing?: string }>();
  const [removing, setRemoving] = useState<Lineup>();
  /** In the app when the player can be told what to do; otherwise in the browser. */
  const watch = (lineup: Lineup) => (jumps(lineup) ? setPlaying(lineup) : visit(lineup.embedUrl ?? lineup.url));
  const remove = useChange<Lineup>({
    parts,
    send: ({ id }) => removeLineup({ path: { guildId: server.id, id }, throwOnError: true }),
    done: () => t('Ln_Removed'),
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
  const toggle = (name: string) => {
    setPointed(undefined);
    setSpot(same(name, spot) ? undefined : name);
  };
  const actions = (lineup: Lineup): Action[] => [
    ...(lineup.canEdit && lineup.side
      ? [{ label: t('Ln_Edit'), icon: 'pencil' as const, onPress: () => setEditing({ lineup }) }]
      : []),
    ...(lineup.side
      ? [{ label: t('Ln_Another'), icon: 'plus' as const, onPress: () => setEditing({ from: lineup }) }]
      : []),
    { label: t('Ln_OpenSite'), icon: 'external', onPress: () => visit(lineup.url) },
    ...(lineup.canRemove
      ? [{ label: t('Ln_Remove'), icon: 'bin' as const, danger: true, onPress: () => setRemoving(lineup) }]
      : []),
  ];
  const row = (lineup: Lineup) => (
    <Card
      key={lineup.id}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderColor: pointed?.id === lineup.id ? colors.warn : colors.border,
      }}
    >
      <IconButton icon="play" label={`${t('Ln_Watch')}: ${label(lineup.landing)}`} onPress={() => watch(lineup)} />
      {/* Pressing the row draws the throw on the map. */}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: pointed?.id === lineup.id }}
        onPress={() => setPointed(pointed?.id === lineup.id ? undefined : lineup)}
        style={{ flex: 1, gap: 4 }}
      >
        <Txt bold lines={1}>
          {label(lineup.landing) ?? ''}
        </Txt>
        <Txt size="small" tone="muted" lines={1}>
          {lineup.throwFrom ? t('Ln_FromSpot', label(lineup.throwFrom) ?? '') : t('Ln_FromUnknown')}
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {lineup.kind && <Badge tone={kindLooks[lineup.kind][1]}>{t(kindLooks[lineup.kind][0])}</Badge>}
          <Badge>{lineup.side?.toUpperCase()}</Badge>
          {lineup.startsAt !== null && <Badge>{clock(lineup.startsAt)}</Badge>}
          {inVideo(page.lineups, lineup).length > 1 && (
            <Badge>{t('Ln_InVideo', inVideo(page.lineups, lineup).length)}</Badge>
          )}
        </View>
      </Pressable>
      <Menu label={`${t('Ln_More')}: ${label(lineup.landing)}`} actions={actions(lineup)} />
    </Card>
  );
  return (
    <>
      <Segments
        value={side}
        options={[
          { value: 'any', label: t('Ln_AnySide') },
          { value: 't', label: 'T' },
          { value: 'ct', label: 'CT' },
        ]}
        onChange={setSide}
      />
      <Segments
        value={kind}
        options={[
          { value: 'any' as const, label: t('Ln_AnyGrenade') },
          ...utilityKinds.map((value) => ({ value, label: t(kindLooks[value][0]) })),
        ]}
        onChange={setKind}
      />
      <Button icon="plus" kind="primary" onPress={() => setEditing({})}>
        {t('Ln_Add')}
      </Button>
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
              node: (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: same(item.name, spot) }}
                  accessibilityLabel={`${label(item.name)}, ${item.count}`}
                  hitSlop={6}
                  onPress={() => toggle(item.name)}
                  style={{
                    paddingHorizontal: 5,
                    paddingVertical: 4,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.6)',
                    backgroundColor: same(item.name, spot) ? '#ffffff' : 'rgba(0,0,0,0.8)',
                  }}
                >
                  <Txt
                    lines={1}
                    style={{ fontSize: 11, lineHeight: 14, color: same(item.name, spot) ? '#000000' : '#ffffff' }}
                  >
                    {`${label(item.name)} ${item.count}`}
                  </Txt>
                </Pressable>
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
        <Txt tone="muted">{t('Ln_NoPicture')}</Txt>
      )}
      {map.imageUrl && (
        <Txt size="small" tone="muted">
          {t('Ln_PressHint')}
        </Txt>
      )}
      {loose.length > 0 && (
        <View style={{ gap: 8 }}>
          {map.imageUrl && (
            <Txt size="small" tone="muted">
              {t('Ln_NotDrawn')}
            </Txt>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {loose.map((item) => (
              <Button key={item.name} selected={same(item.name, spot)} onPress={() => toggle(item.name)}>
                {`${label(item.name)} ${item.count}`}
              </Button>
            ))}
          </View>
        </View>
      )}
      <Txt size="heading">{`${(spot && label(spot)) || t('Ln_AllOn', map.name)} (${shown.length})`}</Txt>
      {spot && <Button onPress={() => toggle(spot)}>{t('Ln_ShowAll')}</Button>}
      {shown.length === 0 && <Empty title={t('Ln_None')} body={t('Ln_NoneBody')} />}
      {shown.length === 0 && spot && (
        <Button icon="plus" onPress={() => setEditing({ landing: spot })}>
          {t('Ln_AddTo', label(spot) ?? '')}
        </Button>
      )}
      {shown.slice(0, most).map(row)}
      {shown.length > most && <Button onPress={() => setMost(most + atOnce)}>{t('Nw_More')}</Button>}
      {thrown.length > 0 && <Txt size="heading">{`${t('Ln_ThrownHere')} (${thrown.length})`}</Txt>}
      {thrown.slice(0, atOnce).map(row)}
      {(waiting.length > 0 || elsewhere > 0) && (
        <Section title={t('Ln_Waiting', waiting.length)}>
          <Txt tone="muted">
            {[t('Ln_WaitingBody'), elsewhere > 0 && t('Ln_WaitingElsewhere', elsewhere)].filter(Boolean).join(' ')}
          </Txt>
          {waiting.slice(0, 30).map((lineup) => (
            <View
              key={lineup.id}
              style={{ gap: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Txt bold>{lineup.provider === 'tikTok' ? 'TikTok' : 'Instagram'}</Txt>
                  <Txt size="small" tone="subtle">
                    {`${person(lineup.addedBy).name}, ${format.ago(lineup.addedAt)}`}
                  </Txt>
                </View>
                <Menu label={t('Ln_More')} actions={actions(lineup)} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button style={{ flex: 1 }} icon="play" onPress={() => watch(lineup)}>
                  {t('Ln_Watch')}
                </Button>
                <Button style={{ flex: 1 }} kind="primary" onPress={() => setEditing({ lineup })}>
                  {t('Ln_Sort')}
                </Button>
              </View>
              {lineup.messageUrl && (
                <Button icon="external" onPress={() => lineup.messageUrl && visit(lineup.messageUrl)}>
                  {t('Ln_Message')}
                </Button>
              )}
            </View>
          ))}
        </Section>
      )}
      {playing && (
        <Video
          lineup={playing}
          page={page}
          title={label(playing.landing) ?? map.name}
          close={() => setPlaying(undefined)}
        />
      )}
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
        body={[t('Ln_RemoveBody'), removing && inVideo(page.lineups, removing).length > 1 && t('Ln_RemoveOthers')]
          .filter(Boolean)
          .join(' ')}
        action={t('Ln_Remove')}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </>
  );
}
