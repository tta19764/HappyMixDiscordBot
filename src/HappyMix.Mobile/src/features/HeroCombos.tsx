import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import {
  type ComboHeroChoice,
  type ComboRow,
  type HeroCombosPage,
  type MetaRank,
  postHeroCombos,
} from '@/api/generated';
import {
  type ComboFilter,
  type ComboPost,
  comboGames,
  comboLaneKeys,
  comboLanes,
  comboPositions,
  comboSizes,
  comboSorts,
  firstCombos,
  laneOf,
  laneResult,
  positionName,
  postCounts,
  postOf,
  postOfOne,
  resized,
  sortsFor,
  withHero,
  withLane,
  withPosition,
} from '@/features/combos';
import { metaRanks, positionIcons } from '@/features/names';
import { ChannelSheet } from '../ChannelSheet';
import { Pick } from '../games/Stats';
import { Choice, Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Empty, Icon, IconButton, Input, Loaded, Rows, Segments, Sheet, Toggle, Txt } from '../ui';
import { Fold, Warning } from './parts';

/** Heroes that win together: how many, on which lanes and with whom is chosen. */
export function HeroCombos() {
  const { queries } = useServer();
  const [filter, setFilter] = useState(firstCombos);
  return (
    <Loaded query={useQuery(queries.heroCombos(filter))}>
      {(page) => <Combos page={page} filter={filter} onChange={setFilter} />}
    </Loaded>
  );
}

interface Props {
  page: HeroCombosPage;
  filter: ComboFilter;
  onChange: (filter: ComboFilter) => void;
}

function Combos({ page, filter, onChange }: Props) {
  const t = useText();
  const { format, server } = useServer();
  const [posting, setPosting] = useState<ComboPost>();
  if (!page.enabled) return <Empty title={t('Cb_Unavailable')} body={t('Cb_NeedsStratz')} />;
  return (
    <>
      {page.failed && (
        <Warning>
          {[t(page.fetchedAt ? 'Gf_MetaOld' : 'Cb_Unavailable'), page.reason && t('Gf_MetaReason', page.reason)]
            .filter(Boolean)
            .join(' ')}
        </Warning>
      )}
      <Choices page={page} filter={filter} onChange={onChange} />
      {page.combos.length > 0 ? (
        <>
          <Button icon="news" onPress={() => setPosting(postOf(filter, 5))}>
            {t('Cb_Post')}
          </Button>
          <Rows>
            {page.combos.map((combo, index) => (
              <Combo
                key={combo.heroes.map((hero) => hero.id).join()}
                combo={combo}
                place={index + 1}
                estimated={page.estimated}
                onPost={() => setPosting(postOfOne(filter, combo))}
              />
            ))}
          </Rows>
        </>
      ) : (
        page.fetchedAt && <Empty title={t('Cb_None')} body={t('Cb_NoneBody')} />
      )}
      {page.fetchedAt && (
        <Txt size="small" tone="muted">
          {t(
            'Meta_Scope',
            format.number(page.matches),
            page.since ? format.dayMonth(page.since) : '—',
            format.ago(page.fetchedAt),
          )}
        </Txt>
      )}
      {posting && (
        <ChannelSheet
          title={t(posting.count === 1 ? 'Cb_PostThis' : 'Cb_Post')}
          lead={t('Cb_PostLead')}
          send={(channelId) =>
            postHeroCombos({ path: { guildId: server.id }, body: { ...posting, channelId }, throwOnError: true })
          }
          close={() => setPosting(undefined)}
        >
          {posting.count > 1 && (
            <>
              <Txt size="small" bold>
                {t('Cb_PostCount')}
              </Txt>
              <Segments
                value={String(posting.count)}
                options={postCounts.map((count) => ({ value: String(count), label: String(count) }))}
                onChange={(count) => setPosting({ ...posting, count: Number(count) })}
              />
            </>
          )}
        </ChannelSheet>
      )}
      <Fold title={t('Cb_ExplainTitle')}>
        {(['Cb_Explain1', 'Cb_ExplainLane', 'Cb_Explain2', 'Cb_Explain3', 'Cb_Explain4'] as const).map((key) => (
          <Txt key={key} tone="muted">
            {t(key)}
          </Txt>
        ))}
      </Fold>
    </>
  );
}

function Choices({ page, filter, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const [open, setOpen] = useState<'positions' | 'heroes'>();
  const names = filter.heroes.flatMap((id) => page.heroes.find((hero) => hero.id === id)?.name ?? []);
  return (
    <>
      <Txt size="small" bold>
        {t('Cb_Size')}
      </Txt>
      <Segments
        value={String(filter.size)}
        options={comboSizes.map((size) => ({ value: String(size), label: String(size) }))}
        onChange={(size) => onChange(resized(filter, Number(size)))}
      />
      <Txt size="small" bold>
        {t('Cb_Lane')}
      </Txt>
      <Segments
        value={laneOf(filter.roles)}
        options={comboLaneKeys.map((lane) => ({
          value: lane,
          label: t(comboLanes[lane].label),
          icon: comboLanes[lane].icon,
        }))}
        onChange={(lane) => onChange(withLane(filter, lane))}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button onPress={() => setOpen('positions')}>
          {filter.roles.length === 0
            ? t('Cb_Positions')
            : filter.roles
                .toSorted((one, other) => one - other)
                .map((role) => t(positionName(role)))
                .join(', ')}
        </Button>
        <Button onPress={() => setOpen('heroes')}>{names.length === 0 ? t('Cb_With') : names.join(', ')}</Button>
        <Select
          label={t('Meta_RankLabel')}
          value={filter.rank}
          onChange={(rank) => onChange({ ...filter, rank })}
          options={(Object.keys(metaRanks) as MetaRank[]).map((value) => ({ value, label: t(metaRanks[value]) }))}
        />
        <Select
          label={t('Cb_MinGames')}
          value={String(filter.games ?? '')}
          onChange={(games) => onChange({ ...filter, games: Number(games) || undefined })}
          options={[
            { value: '', label: t('Cb_MinGamesAuto', format.number(page.leastGames)) },
            ...comboGames.map((games) => ({ value: String(games), label: format.number(games) })),
          ]}
        />
      </View>
      <Segments
        value={filter.sort}
        options={sortsFor(filter.size).map((value) => ({ value, label: t(comboSorts[value]) }))}
        onChange={(sort) => onChange({ ...filter, sort })}
      />
      <Toggle label={t('Cb_Losing')} value={filter.losing} onChange={(losing) => onChange({ ...filter, losing })} />
      <Sheet open={open === 'positions'} close={() => setOpen(undefined)} title={t('Cb_Positions')}>
        {comboPositions.map((position) => (
          <Choice
            key={position}
            label={t(positionName(position))}
            before={<PositionIcon position={position} />}
            selected={filter.roles.includes(position)}
            onPress={() => onChange(withPosition(filter, position))}
          />
        ))}
      </Sheet>
      <Sheet open={open === 'heroes'} close={() => setOpen(undefined)} title={t('Cb_With')}>
        <Heroes heroes={page.heroes} chosen={filter.heroes} onToggle={(hero) => onChange(withHero(filter, hero))} />
      </Sheet>
    </>
  );
}

const heroesAtOnce = 12;

/** The chosen heroes first; the search finds those who don't fit. */
function Heroes({
  heroes,
  chosen,
  onToggle,
}: {
  heroes: ComboHeroChoice[];
  chosen: number[];
  onToggle: (hero: number) => void;
}) {
  const t = useText();
  const [text, setText] = useState('');
  const search = text.trim().toLocaleLowerCase();
  const others = heroes.filter((hero) => !chosen.includes(hero.id) && hero.name.toLocaleLowerCase().includes(search));
  return (
    <>
      <Input label={t('Gf_FindHero')} value={text} onChangeText={setText} />
      {[...heroes.filter((hero) => chosen.includes(hero.id)), ...others.slice(0, heroesAtOnce)].map((hero) => (
        <Choice
          key={hero.id}
          label={hero.name}
          before={<Pick url={hero.imageUrl} />}
          selected={chosen.includes(hero.id)}
          disabled={chosen.length >= 5 && !chosen.includes(hero.id)}
          onPress={() => onToggle(hero.id)}
        />
      ))}
      {others.length === 0 && <Txt tone="muted">{t('Gf_NoHeroes')}</Txt>}
    </>
  );
}

function PositionIcon({ position }: { position: number }) {
  const colors = useColors();
  const icon = positionIcons[position];
  return icon ? <Icon name={icon} size={18} color={colors.subtle} /> : null;
}

function Combo({
  combo,
  place,
  estimated,
  onPost,
}: {
  combo: ComboRow;
  place: number;
  estimated: boolean;
  onPost: () => void;
}) {
  const t = useText();
  const { format } = useServer();
  return (
    <View style={{ flexDirection: 'row', gap: 10, padding: 14 }}>
      <Txt size="small" tone="subtle" style={{ width: 22 }}>
        {place}
      </Txt>
      <View style={{ flex: 1, gap: 8 }}>
        {combo.heroes.map((hero) => (
          <View key={hero.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pick url={hero.imageUrl} />
            <Txt bold lines={1} style={{ flex: 1 }}>
              {hero.name}
            </Txt>
            <PositionIcon position={hero.position} />
            <Txt size="caption" tone="subtle">
              {t(positionName(hero.position))}
            </Txt>
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt bold tone={combo.winRate >= 50 ? 'mint' : 'text'}>
            {`${estimated ? '≈ ' : ''}${format.number(combo.winRate, 1)}%`}
          </Txt>
          <Txt size="caption" tone="subtle" style={{ flex: 1 }}>
            {t(estimated ? 'Cb_Estimate' : 'Cb_WinRate')}
          </Txt>
          <IconButton icon="news" label={t('Cb_PostThis')} onPress={onPost} />
        </View>
        <Txt size="small" tone="muted">
          {[
            t('Cb_Synergy', `${combo.synergy > 0 ? '+' : ''}${format.number(combo.synergy, 1)}`),
            t(estimated ? 'Cb_LeastGames' : 'Cb_Games', format.number(combo.games)),
            combo.lane && t(...laneResult(combo.lane)),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Txt>
      </View>
    </View>
  );
}
