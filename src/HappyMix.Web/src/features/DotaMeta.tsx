import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Fold, Note } from '@/admin/parts';
import type { DotaLane, DotaMetaPage, MetaHeroRow, MetaPatch, MetaRank, MetaSort } from '@/api/generated';
import { Bar, Card } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

export const metaRanks: Record<MetaRank, TextKey> = {
  all: 'Meta_Rank_All',
  heraldGuardian: 'Meta_Rank_HeraldGuardian',
  crusaderArchon: 'Meta_Rank_CrusaderArchon',
  legendAncient: 'Meta_Rank_LegendAncient',
  divineImmortal: 'Meta_Rank_DivineImmortal',
};
export const metaPatches: Record<MetaPatch, TextKey> = {
  current: 'Meta_Patch_Current',
  lastWeek: 'Meta_Patch_LastWeek',
};
export const metaSorts: Record<MetaSort, TextKey> = {
  score: 'Meta_Sort_Score',
  winRate: 'Meta_Sort_WinRate',
  pickRate: 'Meta_Sort_PickRate',
};
const positions: TextKey[] = ['Meta_Pos_0', 'Meta_Pos_1', 'Meta_Pos_2', 'Meta_Pos_3', 'Meta_Pos_4', 'Meta_Pos_5'];
const lanes: Record<DotaLane, TextKey> = { safe: 'Meta_Lane_Safe', mid: 'Meta_Lane_Mid', off: 'Meta_Lane_Off' };
const pickRates = [0, 0.5, 1, 2, 3, 5];
const keysOf = <Key extends string>(record: Record<Key, TextKey>) => Object.keys(record) as Key[];

/** The strongest heroes of the patch, by role and rank. */
export function DotaMeta() {
  const t = useText();
  const { queries } = useServer();
  const [filter, setFilter] = useState<{ position?: number; rank?: MetaRank; patch?: MetaPatch }>({});
  return (
    <Loaded query={useQuery(queries.dotaMeta(filter))} skeleton="h-120">
      {(meta) => (
        <div className="page-in space-y-5">
          {meta.failed && (
            <Note tone="warn">
              {t(meta.heroes || !meta.byRole ? 'Gf_MetaOld' : 'Gf_MetaLanes')}
              {meta.reason && ` ${t('Gf_MetaReason', meta.reason)}`}
            </Note>
          )}
          {meta.byRole && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
              <div className="min-w-0 sm:col-span-2">
                <span className="mb-1.5 block text-small font-medium">{t('Meta_Role')}</span>
                <Segments
                  label={t('Meta_Role')}
                  value={String(filter.position ?? meta.position)}
                  options={positions.map((label, value) => ({ value: String(value), label: t(label) }))}
                  onChange={(value) => setFilter({ ...filter, position: Number(value) })}
                />
              </div>
              <Field label={t('Meta_RankLabel')}>
                <select
                  value={filter.rank ?? meta.rank}
                  onChange={(event) => setFilter({ ...filter, rank: event.target.value as MetaRank })}
                  className={inputClass}
                >
                  {keysOf(metaRanks).map((value) => (
                    <option key={value} value={value}>
                      {t(metaRanks[value])}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('Meta_PatchLabel')}>
                <select
                  value={filter.patch ?? meta.patch}
                  onChange={(event) => setFilter({ ...filter, patch: event.target.value as MetaPatch })}
                  className={inputClass}
                >
                  {keysOf(metaPatches).map((value) => (
                    <option key={value} value={value}>
                      {value === 'current' && meta.patchName ? t('Meta_Patch', meta.patchName) : t(metaPatches[value])}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
          {meta.heroes ? <Heroes meta={meta} heroes={meta.heroes} /> : <Lanes meta={meta} />}
        </div>
      )}
    </Loaded>
  );
}

const orders: Record<MetaSort, (hero: MetaHeroRow) => number> = {
  score: (hero) => hero.score ?? 0,
  winRate: (hero) => hero.winRate,
  pickRate: (hero) => hero.pickRate ?? 0,
};

function Heroes({ meta, heroes }: { meta: DotaMetaPage; heroes: MetaHeroRow[] }) {
  const t = useText();
  const { format } = useServer();
  const [sort, setSort] = useState<MetaSort>('score');
  const [least, setLeast] = useState(1);
  const [text, setText] = useState('');
  const ranked = heroes
    .filter((hero) => (hero.pickRate ?? 0) >= least)
    .toSorted((one, other) => orders[sort](other) - orders[sort](one))
    .map((hero, index) => ({ hero, place: index + 1 }))
    .filter(({ hero }) => hero.name.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()));
  const most = Math.max(1, ...heroes.map((hero) => hero.pickRate ?? 0));
  return (
    <>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <Segments
            label={t('Meta_SortLabel')}
            value={sort}
            options={keysOf(metaSorts).map((value) => ({ value, label: t(metaSorts[value]) }))}
            onChange={setSort}
          />
          <select
            aria-label={t('Meta_MinPick')}
            value={least}
            onChange={(event) => setLeast(Number(event.target.value))}
            className={cn(inputClass, 'sm:w-auto')}
          >
            {pickRates.map((value) => (
              <option key={value} value={value}>
                {value === 0
                  ? t('Meta_MinPick_Any')
                  : `${t('Meta_MinPick')} ${t('Meta_MinPick_N', format.number(value, 1))}`}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label={t('Gf_FindHero')}
            placeholder={t('Gf_FindHero')}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className={cn(inputClass, 'sm:ml-auto sm:w-56')}
          />
        </div>
        {ranked.length === 0 ? (
          <p className="border-t border-border p-4 text-text-muted">{t('Gf_NoHeroes')}</p>
        ) : (
          <ol>
            {ranked.map(({ hero, place }) => (
              <li
                key={hero.id}
                className="grid grid-cols-[1.75rem_auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-border px-4 py-2.5 md:grid-cols-[1.75rem_auto_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
              >
                <span className="text-right text-small text-text-subtle tabular-nums">{place}</span>
                <Pick name={hero.name} url={hero.imageUrl} className="h-9 w-16" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{hero.name}</span>
                  <span className="block text-caption text-text-subtle">
                    {t('Meta_Games', format.number(hero.games))}
                  </span>
                </span>
                <Measure
                  label={t('Meta_Sort_WinRate')}
                  text={`${format.number(hero.winRate, 1)}%`}
                  // 40–60% is where heroes differ.
                  value={Math.min(1, Math.max(0, (hero.winRate - 40) / 20))}
                  good={hero.winRate >= 50}
                />
                <Measure
                  label={t('Meta_Sort_PickRate')}
                  text={`${format.number(hero.pickRate ?? 0, 1)}%`}
                  value={(hero.pickRate ?? 0) / most}
                  wide
                />
                <Builds hero={hero} className="max-md:col-span-4 max-md:pl-10" />
              </li>
            ))}
          </ol>
        )}
      </Card>
      <p className="text-small text-text-muted">
        {t(
          'Meta_Scope',
          format.number(meta.matches),
          meta.since ? format.dayMonth(meta.since) : '—',
          meta.fetchedAt ? format.ago(meta.fetchedAt) : '—',
        )}
      </p>
      <Fold title={t('Meta_ExplainTitle')}>
        <div className="max-w-prose space-y-3 text-text-muted">
          {(['Meta_Explain1', 'Meta_Explain2', 'Meta_Explain3', 'Meta_Explain4'] as const).map((key) => (
            <p key={key}>{t(key)}</p>
          ))}
        </div>
      </Fold>
    </>
  );
}

const Measure = ({
  label,
  text,
  value,
  good,
  wide,
}: {
  label: string;
  text: string;
  value: number;
  good?: boolean;
  wide?: boolean;
}) => (
  <span className={cn('min-w-0 text-small max-md:text-right', wide && 'max-md:hidden')}>
    <span className="flex items-baseline gap-2 max-md:flex-col max-md:items-end max-md:gap-0">
      <b className={cn('text-body font-semibold tabular-nums', good && 'text-mint')}>{text}</b>
      <span className="truncate text-caption text-text-subtle">{label}</span>
    </span>
    <span className="mt-1 block max-md:hidden">
      <Bar value={value} tone={good ? 'good' : wide ? 'info' : 'plain'} />
    </span>
  </span>
);

function Builds({ hero, className }: { hero: MetaHeroRow; className?: string }) {
  const t = useText();
  return (
    <span className={cn('flex gap-2', className)}>
      {(
        [
          ['STRATZ', hero.stratz, 'Meta_BuildsStratz'],
          ['D2PT', hero.proTracker, 'Meta_BuildsD2pt'],
        ] as const
      ).map(([name, url, help]) => (
        <a
          key={name}
          href={url}
          target="_blank"
          rel="noreferrer"
          title={t(help)}
          aria-label={`${name}: ${t('Meta_BuildsFor', hero.name)}`}
          className="flex min-h-8 items-center rounded-control border border-border-strong px-2.5 text-caption font-medium hover:border-border-hover hover:bg-hover max-md:min-h-10 max-md:flex-1 max-md:justify-center"
        >
          {name}
        </a>
      ))}
    </span>
  );
}

function Lanes({ meta }: { meta: DotaMetaPage }) {
  const t = useText();
  const { format } = useServer();
  if (meta.lanes.length === 0) return <Empty title={t('Gf_MetaNone')} body={t('Gf_MetaNoneBody')} />;
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {meta.lanes.map(({ lane, heroes }) => (
          <Block key={lane} title={t(lanes[lane])}>
            <ol className="space-y-3">
              {heroes.slice(0, 10).map((hero) => (
                <li key={hero.id} className="flex items-center gap-3 text-small">
                  <Pick name={hero.name} url={hero.imageUrl} />
                  <span className="min-w-0 flex-1 truncate font-medium">{hero.name}</span>
                  <b className="font-semibold tabular-nums">{format.number(hero.winRate, 1)}%</b>
                  <Builds hero={hero} className="[&>a]:max-md:min-h-9" />
                </li>
              ))}
            </ol>
          </Block>
        ))}
      </div>
      <p className="text-small text-text-muted">{t('Meta_Source')}</p>
    </>
  );
}
