import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Fold, Note } from '@/admin/parts';
import { type ComboRow, type HeroCombosPage, type MetaRank, postHeroCombos } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { ChannelSheet } from '@/plan/ChannelSheet';
import { Check, Empty, Field, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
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
} from './combos';
import { metaRanks, positionIcons } from './names';

/** Heroes that win together: how many, on which lanes and with whom is chosen. */
export function HeroCombos() {
  const { queries } = useServer();
  const [filter, setFilter] = useState(firstCombos);
  return (
    <Loaded query={useQuery(queries.heroCombos(filter))} skeleton="h-120">
      {(page) => <Combos page={page} filter={filter} onChange={setFilter} />}
    </Loaded>
  );
}

function Combos({
  page,
  filter,
  onChange,
}: {
  page: HeroCombosPage;
  filter: ComboFilter;
  onChange: (filter: ComboFilter) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const [posting, setPosting] = useState<ComboPost>();
  if (!page.enabled) return <Empty title={t('Cb_Unavailable')} body={t('Cb_NeedsStratz')} />;
  return (
    <div className="page-in space-y-5">
      {page.failed && (
        <Note tone="warn">
          {t(page.fetchedAt ? 'Gf_MetaOld' : 'Cb_Unavailable')}
          {page.reason && ` ${t('Gf_MetaReason', page.reason)}`}
        </Note>
      )}
      <Choices page={page} filter={filter} onChange={onChange} />
      {page.combos.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="flex justify-end border-b border-border px-4 py-3">
            <Button className="max-sm:w-full" onClick={() => setPosting(postOf(filter, 5))}>
              <Icon name="news" />
              {t('Cb_Post')}
            </Button>
          </div>
          <ol>
            {page.combos.map((combo, index) => (
              <Combo
                key={combo.heroes.map((hero) => hero.id).join()}
                combo={combo}
                place={index + 1}
                estimated={page.estimated}
                onPost={() => setPosting(postOfOne(filter, combo))}
              />
            ))}
          </ol>
        </Card>
      ) : (
        page.fetchedAt && <Empty title={t('Cb_None')} body={t('Cb_NoneBody')} />
      )}
      {page.fetchedAt && (
        <p className="text-small text-text-muted">
          {t(
            'Meta_Scope',
            format.number(page.matches),
            page.since ? format.dayMonth(page.since) : '—',
            format.ago(page.fetchedAt),
          )}
        </p>
      )}
      {posting && <PostCombos post={posting} onChange={setPosting} close={() => setPosting(undefined)} />}
      <Fold title={t('Cb_ExplainTitle')}>
        <div className="max-w-prose space-y-3 text-text-muted">
          {(['Cb_Explain1', 'Cb_ExplainLane', 'Cb_Explain2', 'Cb_Explain3', 'Cb_Explain4'] as const).map((key) => (
            <p key={key}>{t(key)}</p>
          ))}
        </div>
      </Fold>
    </div>
  );
}

function PostCombos({
  post,
  onChange,
  close,
}: {
  post: ComboPost;
  onChange: (post: ComboPost) => void;
  close: () => void;
}) {
  const t = useText();
  const { server } = useServer();
  return (
    <ChannelSheet
      title={t(post.count === 1 ? 'Cb_PostThis' : 'Cb_Post')}
      lead={t('Cb_PostLead')}
      send={(channelId) =>
        postHeroCombos({ path: { guildId: server.id }, body: { ...post, channelId }, throwOnError: true })
      }
      close={close}
    >
      {post.count > 1 && (
        <div className="mb-4">
          <Labelled label={t('Cb_PostCount')}>
            <Segments
              label={t('Cb_PostCount')}
              value={String(post.count)}
              options={postCounts.map((count) => ({ value: String(count), label: count }))}
              onChange={(count) => onChange({ ...post, count: Number(count) })}
            />
          </Labelled>
        </div>
      )}
    </ChannelSheet>
  );
}

function Choices({
  page,
  filter,
  onChange,
}: {
  page: HeroCombosPage;
  filter: ComboFilter;
  onChange: (filter: ComboFilter) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const chosen = filter.heroes.flatMap((id) => page.heroes.find((hero) => hero.id === id) ?? []);
  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <Labelled label={t('Cb_Size')}>
          <Segments
            label={t('Cb_Size')}
            value={String(filter.size)}
            options={comboSizes.map((size) => ({ value: String(size), label: size }))}
            onChange={(size) => onChange(resized(filter, Number(size)))}
          />
        </Labelled>
        <Labelled label={t('Cb_Lane')}>
          <Segments
            label={t('Cb_Lane')}
            value={laneOf(filter.roles)}
            options={comboLaneKeys.map((lane) => {
              const { label, icon } = comboLanes[lane];
              return {
                value: lane,
                label: (
                  <>
                    {icon && <Icon name={icon} className="size-4.5" />}
                    {t(label)}
                  </>
                ),
              };
            })}
            onChange={(lane) => onChange(withLane(filter, lane))}
          />
        </Labelled>
        <Field label={t('Meta_RankLabel')} className="max-sm:w-full">
          <select
            value={filter.rank}
            onChange={(event) => onChange({ ...filter, rank: event.target.value as MetaRank })}
            className={inputClass}
          >
            {(Object.keys(metaRanks) as MetaRank[]).map((rank) => (
              <option key={rank} value={rank}>
                {t(metaRanks[rank])}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Cb_MinGames')} className="max-sm:w-full">
          <select
            value={filter.games ?? ''}
            onChange={(event) => onChange({ ...filter, games: Number(event.target.value) || undefined })}
            className={inputClass}
          >
            <option value="">{t('Cb_MinGamesAuto', format.number(page.leastGames))}</option>
            {comboGames.map((games) => (
              <option key={games} value={games}>
                {format.number(games)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Labelled label={t('Cb_Positions')}>
        <fieldset aria-label={t('Cb_Positions')} className="flex flex-wrap gap-2">
          {comboPositions.map((position) => (
            <button
              key={position}
              type="button"
              aria-pressed={filter.roles.includes(position)}
              onClick={() => onChange(withPosition(filter, position))}
              className="icon-host inline-flex min-h-8 items-center gap-1.5 rounded-control border border-border-strong px-3 text-small font-medium text-text-muted transition-colors duration-120 hover:bg-hover hover:text-text aria-pressed:border-brand aria-pressed:text-text aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset max-md:min-h-10"
            >
              <PositionIcon position={position} />
              {t(positionName(position))}
            </button>
          ))}
        </fieldset>
      </Labelled>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('Cb_With')} className="max-sm:w-full">
          <select
            value=""
            disabled={filter.heroes.length >= 5}
            onChange={(event) => onChange(withHero(filter, Number(event.target.value)))}
            className={inputClass}
          >
            <option value="">{t('Cb_AddHero')}</option>
            {page.heroes
              .filter((hero) => !filter.heroes.includes(hero.id))
              .map((hero) => (
                <option key={hero.id} value={hero.id}>
                  {hero.name}
                </option>
              ))}
          </select>
        </Field>
        {chosen.map((hero) => (
          <button
            key={hero.id}
            type="button"
            aria-label={t('Cb_RemoveHero', hero.name)}
            onClick={() => onChange(withHero(filter, hero.id))}
            className="flex min-h-10 items-center gap-2 rounded-control border border-border-strong pr-2 pl-1.5 text-small font-medium hover:border-border-hover hover:bg-hover max-md:min-h-11"
          >
            <Pick name={hero.name} url={hero.imageUrl} />
            {hero.name}
            <Icon name="close" className="text-text-subtle" />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Segments
          label={t('Meta_SortLabel')}
          value={filter.sort}
          options={sortsFor(filter.size).map((sort) => ({ value: sort, label: t(comboSorts[sort]) }))}
          onChange={(sort) => onChange({ ...filter, sort })}
        />
        <Check
          label={t('Cb_Losing')}
          checked={filter.losing}
          onChange={(event) => onChange({ ...filter, losing: event.target.checked })}
        />
      </div>
    </Card>
  );
}

const Labelled = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0 max-w-full">
    <span className="mb-1.5 block text-small font-medium">{label}</span>
    {children}
  </div>
);

const PositionIcon = ({ position }: { position: number }) => {
  const icon = positionIcons[position];
  return icon ? <Icon name={icon} className="size-4.5" /> : null;
};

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
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] gap-x-3 gap-y-2 border-t border-border px-4 py-3 first:border-t-0 md:grid-cols-[1.75rem_minmax(0,1fr)_15rem_auto] md:items-center">
      <span className="pt-1.5 text-right text-small text-text-subtle tabular-nums md:pt-0">{place}</span>
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {combo.heroes.map((hero) => (
          <li key={hero.id} className="flex min-w-0 items-center gap-2">
            <Pick name={hero.name} url={hero.imageUrl} className="h-9 w-16" />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{hero.name}</span>
              <span className="flex items-center gap-1 text-caption text-text-subtle">
                <PositionIcon position={hero.position} />
                {t(positionName(hero.position))}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="max-md:order-last text-small max-md:col-span-2 max-md:col-start-2">
        <p className="flex items-baseline gap-2">
          <b className={cn('text-body font-semibold tabular-nums', combo.winRate >= 50 && 'text-mint')}>
            {estimated && '≈ '}
            {format.number(combo.winRate, 1)}%
          </b>
          <span className="text-caption text-text-subtle">{t(estimated ? 'Cb_Estimate' : 'Cb_WinRate')}</span>
        </p>
        <p className="text-caption text-text-muted">
          {t('Cb_Synergy', `${combo.synergy > 0 ? '+' : ''}${format.number(combo.synergy, 1)}`)}
        </p>
        <p className="text-caption text-text-subtle">
          {t(estimated ? 'Cb_LeastGames' : 'Cb_Games', format.number(combo.games))}
        </p>
        {combo.lane && <p className="text-caption text-text-subtle">{t(...laneResult(combo.lane))}</p>}
      </div>
      <IconButton label={t('Cb_PostThis')} onClick={onPost}>
        <Icon name="news" />
      </IconButton>
    </li>
  );
}
