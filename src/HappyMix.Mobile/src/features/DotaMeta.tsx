import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import type { DotaMetaPage, MetaHeroRow, MetaPatch, MetaRank, MetaSort } from '@/api/generated';
import {
  laneIcons,
  lanes,
  metaOrders,
  metaPatches,
  metaPositions,
  metaRanks,
  metaSorts,
  pickRates,
  positionIcons,
} from '@/features/names';
import type { TextKey } from '@/lib/textKey';
import { Pick } from '../games/Stats';
import { Select } from '../pickers';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Bar, Button, Empty, Icon, Input, Loaded, Rows, Section, Segments, Txt } from '../ui';
import { Fold, Warning } from './parts';

const keysOf = <Key extends string>(record: Record<Key, TextKey>) => Object.keys(record) as Key[];
const atOnce = 30;

/** The strongest heroes of the patch, by role and rank. */
export function DotaMeta() {
  const t = useText();
  const { queries } = useServer();
  const [filter, setFilter] = useState<{ position?: number; rank?: MetaRank; patch?: MetaPatch }>({});
  return (
    <Loaded query={useQuery(queries.dotaMeta(filter))}>
      {(meta) => (
        <>
          {meta.failed && (
            <Warning>
              {[
                t(meta.heroes || !meta.byRole ? 'Gf_MetaOld' : 'Gf_MetaLanes'),
                meta.reason && t('Gf_MetaReason', meta.reason),
              ]
                .filter(Boolean)
                .join(' ')}
            </Warning>
          )}
          {meta.byRole && (
            <>
              <Segments
                value={String(filter.position ?? meta.position)}
                options={metaPositions.map((label, value) => ({
                  value: String(value),
                  label: t(label),
                  icon: positionIcons[value],
                }))}
                onChange={(value) => setFilter({ ...filter, position: Number(value) })}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Select
                  label={t('Meta_RankLabel')}
                  value={filter.rank ?? meta.rank}
                  onChange={(rank) => setFilter({ ...filter, rank })}
                  options={keysOf(metaRanks).map((value) => ({ value, label: t(metaRanks[value]) }))}
                />
                <Select
                  label={t('Meta_PatchLabel')}
                  value={filter.patch ?? meta.patch}
                  onChange={(patch) => setFilter({ ...filter, patch })}
                  options={keysOf(metaPatches).map((value) => ({
                    value,
                    label:
                      value === 'current' && meta.patchName ? t('Meta_Patch', meta.patchName) : t(metaPatches[value]),
                  }))}
                />
              </View>
            </>
          )}
          {meta.heroes ? <Heroes meta={meta} heroes={meta.heroes} /> : <Lanes meta={meta} />}
        </>
      )}
    </Loaded>
  );
}

function Heroes({ meta, heroes }: { meta: DotaMetaPage; heroes: MetaHeroRow[] }) {
  const t = useText();
  const { format } = useServer();
  const [sort, setSort] = useState<MetaSort>('score');
  const [least, setLeast] = useState('1');
  const [text, setText] = useState('');
  const [shown, setShown] = useState(atOnce);
  const ranked = heroes
    .filter((hero) => (hero.pickRate ?? 0) >= Number(least))
    .toSorted((one, other) => metaOrders[sort](other) - metaOrders[sort](one))
    .map((hero, index) => ({ hero, place: index + 1 }))
    .filter(({ hero }) => hero.name.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()));
  return (
    <>
      <Segments
        value={sort}
        options={keysOf(metaSorts).map((value) => ({ value, label: t(metaSorts[value]) }))}
        onChange={setSort}
      />
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Meta_MinPick')}
          value={least}
          onChange={setLeast}
          options={pickRates.map((value) => ({
            value: String(value),
            label:
              value === 0
                ? t('Meta_MinPick_Any')
                : `${t('Meta_MinPick')} ${t('Meta_MinPick_N', format.number(value, 1))}`,
          }))}
        />
      </View>
      <Input label={t('Gf_FindHero')} value={text} onChangeText={setText} />
      {ranked.length === 0 ? (
        <Txt tone="muted">{t('Gf_NoHeroes')}</Txt>
      ) : (
        <Rows>
          {ranked.slice(0, shown).map(({ hero, place }) => (
            <View key={hero.id} style={{ padding: 14, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Txt size="small" tone="subtle" style={{ width: 26 }}>
                  {place}
                </Txt>
                <Pick url={hero.imageUrl} />
                <View style={{ flex: 1 }}>
                  <Txt bold lines={1}>
                    {hero.name}
                  </Txt>
                  <Txt size="caption" tone="subtle">
                    {`${t('Meta_Games', format.number(hero.games))} · ${t('Meta_Sort_PickRate')} ${format.number(hero.pickRate ?? 0, 1)}%`}
                  </Txt>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt bold tone={hero.winRate >= 50 ? 'mint' : 'text'}>
                    {`${format.number(hero.winRate, 1)}%`}
                  </Txt>
                  <Txt size="caption" tone="subtle">
                    {t('Meta_Sort_WinRate')}
                  </Txt>
                </View>
              </View>
              {/* 40–60% is where heroes differ. */}
              <Bar value={(hero.winRate - 40) / 20} good={hero.winRate >= 50} />
              <Builds hero={hero} />
            </View>
          ))}
        </Rows>
      )}
      {ranked.length > shown && <Button onPress={() => setShown(shown + atOnce)}>{t('Nw_More')}</Button>}
      <Txt size="small" tone="muted">
        {t(
          'Meta_Scope',
          format.number(meta.matches),
          meta.since ? format.dayMonth(meta.since) : '—',
          meta.fetchedAt ? format.ago(meta.fetchedAt) : '—',
        )}
      </Txt>
      <Fold title={t('Meta_ExplainTitle')}>
        {(['Meta_Explain1', 'Meta_Explain2', 'Meta_Explain3', 'Meta_Explain4'] as const).map((key) => (
          <Txt key={key} tone="muted">
            {t(key)}
          </Txt>
        ))}
      </Fold>
    </>
  );
}

const Builds = ({ hero }: { hero: MetaHeroRow }) => (
  <View style={{ flexDirection: 'row', gap: 8 }}>
    <Button style={{ flex: 1 }} onPress={() => visit(hero.stratz)}>
      STRATZ
    </Button>
    <Button style={{ flex: 1 }} onPress={() => visit(hero.proTracker)}>
      D2PT
    </Button>
  </View>
);

function Lanes({ meta }: { meta: DotaMetaPage }) {
  const t = useText();
  const { format } = useServer();
  const colors = useColors();
  if (meta.lanes.length === 0) return <Empty title={t('Gf_MetaNone')} body={t('Gf_MetaNoneBody')} />;
  return (
    <>
      {meta.lanes.map(({ lane, heroes }) => (
        <Section key={lane} title={t(lanes[lane])} aside={<Icon name={laneIcons[lane]} color={colors.subtle} />}>
          {heroes.slice(0, 10).map((hero) => (
            <View key={hero.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pick url={hero.imageUrl} />
                <Txt lines={1} style={{ flex: 1 }}>
                  {hero.name}
                </Txt>
                <Txt bold>{`${format.number(hero.winRate, 1)}%`}</Txt>
              </View>
              <Builds hero={hero} />
            </View>
          ))}
        </Section>
      ))}
      <Txt size="small" tone="muted">
        {t('Meta_Source')}
      </Txt>
    </>
  );
}
