import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Badge, Bar, Button, Card } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Check, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  abilities,
  firstFilter,
  goesInto,
  goldOfRun,
  grows,
  type Hero,
  heroes,
  heroesFor,
  heroOf,
  heroPicture,
  item,
  type Kind,
  kinds,
  type Level,
  leftOf,
  levels,
  type Run,
  reasons,
  type Step,
  say,
  souvenirs,
  stages,
  stepsOf,
  totalOf,
  troubles,
  withBought,
} from './event';
import { AbilityPicture, HeroButton, ItemPicture, Search, SouvenirPicture } from './parts';
import { partnersOf } from './picks';

type Change = (run: Run) => void;

/** What to buy with every hero, taken from the runs that won. */
export function Builds({ run, onChange }: { run: Run; onChange: Change }) {
  const hero = heroes.find(({ key }) => key === run.hero);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <Heroes run={run} onChange={onChange} />
      {hero && <Build key={hero.key} hero={hero} run={run} onChange={onChange} />}
    </div>
  );
}

function Heroes({ run, onChange }: { run: Run; onChange: Change }) {
  const t = useText();
  const { format } = useServer();
  const [filter, setFilter] = useState(firstFilter);
  const found = heroesFor(filter, run.level);
  return (
    <Card className="min-w-0 space-y-3 p-4">
      <Search label={t('De_FindHero')} value={filter.search} onChange={(search) => setFilter({ ...filter, search })} />
      <Segments
        fill
        label={t('De_Kind')}
        value={filter.kind}
        options={[
          { value: 'all' as const, label: t('De_KindAll') },
          ...(Object.keys(kinds) as Kind[]).map((kind) => ({ value: kind, label: t(kinds[kind]) })),
        ]}
        onChange={(kind) => setFilter({ ...filter, kind })}
      />
      <Check
        label={t('De_Free')}
        checked={filter.free}
        onChange={(event) => setFilter({ ...filter, free: event.target.checked })}
      />
      {found.length > 0 && <p className="text-caption text-text-subtle">{t('De_HeroesHint')}</p>}
      {found.length > 0 ? (
        <ul className="no-scrollbar -mx-1 grid auto-cols-[6.25rem] grid-flow-col grid-rows-2 gap-2 overflow-x-auto p-1 lg:max-h-[60vh] lg:grid-flow-row lg:grid-cols-3 lg:grid-rows-none lg:overflow-y-auto">
          {found.map((hero) => (
            <li key={hero.key}>
              <HeroButton
                hero={hero.key}
                chosen={run.hero === hero.key}
                note={`${format.number(hero.winRate)}%`}
                onClick={() => onChange({ ...run, hero: hero.key })}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-center text-text-muted">
          <strong className="block font-semibold text-text">{t('De_NoHero')}</strong>
          {t('De_NoHeroBody')}
        </p>
      )}
    </Card>
  );
}

function Build({ hero, run, onChange }: { hero: Hero; run: Run; onChange: Change }) {
  const t = useText();
  const { format } = useServer();
  const build = hero[run.level];
  const bought = run.bought[hero.key] ?? [];
  const steps = stepsOf(build);
  const total = totalOf(steps);
  const left = leftOf(steps, bought);
  return (
    <div className="page-in min-w-0 space-y-5">
      <Card>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4 p-4 sm:p-5">
          <Pick name={hero.name} url={heroPicture(hero.key)} className="h-16 w-28" />
          <div className="min-w-0 flex-1 basis-48 space-y-1.5">
            <h3 className="text-heading font-semibold">{hero.name}</h3>
            <div className="flex flex-wrap gap-2">
              <Badge>{t(kinds[hero.kind])}</Badge>
              <Badge tone={hero.cogs ? 'plain' : 'good'}>
                {hero.cogs ? t.count('De_Price', hero.cogs) : t('De_IsFree')}
              </Badge>
              {hero.story && <Badge tone="warn">{t('De_Story')}</Badge>}
            </div>
          </div>
          <div className="max-sm:w-full">
            <p className="mb-1.5 text-small font-medium">{t('De_Level')}</p>
            <Segments
              fill
              label={t('De_Level')}
              value={run.level}
              options={(['low', 'high'] satisfies Level[]).map((level) => ({
                value: level,
                label: say(levels[level], t.language),
              }))}
              onChange={(level) => onChange({ ...run, level })}
            />
          </div>
        </div>
        <div className="space-y-2 border-t border-border px-4 py-3 sm:px-5">
          <p className="flex flex-wrap justify-between gap-x-6 gap-y-1">
            <span>
              {t('De_Total')}: <Gold value={total} />
            </span>
            <span className="text-text-muted">
              {t('De_Left')}: <Gold value={left} />
            </span>
          </p>
          <Bar tone="good" value={1 - left / total} />
          <p className="text-small text-text-muted">
            {total > goldOfRun && `${t('De_TooMuch', format.number(goldOfRun))} `}
            {t('De_Won', format.number(build.winRate))} · {t('De_From', format.number(build.games))}
          </p>
        </div>
      </Card>
      <Card>
        <h3 className="border-b border-border px-4 py-3 font-semibold sm:px-5">{t('De_Order')}</h3>
        <ol key={run.level} className="page-in divide-y divide-border">
          {steps.map((step, index) => (
            <Row
              key={step.key}
              step={step}
              place={index + 1}
              bought={bought.includes(step.key)}
              onToggle={() => onChange(withBought(run, step.key))}
            />
          ))}
        </ol>
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <h3 className="font-semibold">{t('De_Start')}</h3>
          <p className="mt-1 text-small text-text-muted">{t('De_StartLead')}</p>
          <ul className="mt-3 space-y-3">
            {build.first.map(({ item: key }) => {
              const into = goesInto(key, build);
              return (
                <Small key={key} item={key} reason={reasons[key]?.[t.language]}>
                  {into && (
                    <span className="block text-caption text-mint">
                      {t('De_Into', say(item(into).name, t.language))}
                    </span>
                  )}
                </Small>
              );
            })}
          </ul>
        </Card>
        <Card className="p-4 sm:p-5">
          <h3 className="font-semibold">{t('De_Swaps')}</h3>
          <ul className="mt-3 space-y-3">
            {build.swaps.map(({ trouble, item: key }) => (
              <Small key={trouble} item={key} title={t(troubles[trouble])} reason={reasons[key]?.[t.language]} />
            ))}
          </ul>
        </Card>
        <Card className="p-4 sm:p-5">
          <h3 className="mb-3 font-semibold">{t('De_Partners')}</h3>
          <ul className="space-y-2">
            {partnersOf(hero.key, run.level).map(({ hero: key, winRate }) => (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => onChange({ ...run, hero: key })}
                  className="flex min-h-11 w-full items-center gap-3 rounded-control px-2 text-left transition-colors duration-120 hover:bg-hover"
                >
                  <Pick name={heroOf(key).name} url={heroPicture(key)} />
                  <span className="min-w-0 flex-1 truncate font-medium">{heroOf(key).name}</span>
                  <span className="text-small text-text-muted tabular-nums">{t('De_Won', format.number(winRate))}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4 sm:p-5">
          <h3 className="font-semibold">{t('De_Souvenirs')}</h3>
          <p className="mt-1 text-small text-text-muted">{t('De_SouvenirsLead')}</p>
          <ul className="mt-3 space-y-3">
            {hero.souvenirs.slice(0, 5).map(({ key, winRate }) => {
              const found = souvenirs.find((one) => one.key === key);
              return (
                found && (
                  <li key={key} className="flex gap-3">
                    <SouvenirPicture souvenir={found} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap justify-between gap-x-3">
                        <strong className="font-medium">{say(found.name, t.language)}</strong>
                        <span className="text-small text-text-muted tabular-nums">
                          {t('De_Won', format.number(winRate))}
                        </span>
                      </p>
                      <p className="text-small text-text-muted">{found.text[t.language]}</p>
                    </div>
                  </li>
                )
              );
            })}
          </ul>
          <Button className="mt-4" onClick={() => onChange({ ...run, part: 'souvenirs' })}>
            {t('De_AllSouvenirs')}
          </Button>
        </Card>
        <Card className="p-4 sm:p-5">
          <h3 className="font-semibold">{t('De_Skills')}</h3>
          <p className="mt-1 text-small text-text-muted">{t('De_SkillsLead')}</p>
          <ol className="mt-3 flex flex-wrap gap-2">
            {hero.skills.map((key, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a skill comes several times, and the order never changes.
              <li key={index} className="text-center text-caption text-text-muted tabular-nums">
                <AbilityPicture ability={key} />
                {index + 1}
              </li>
            ))}
          </ol>
          <ul className="mt-3 space-y-1 text-small text-text-muted">
            {[...new Set(hero.skills)].map((key) => (
              <li key={key}>
                <span className="font-medium text-text">{say(abilities[key]?.name ?? key, t.language)}</span>:{' '}
                {hero.skills.flatMap((one, index) => (one === key ? [index + 1] : [])).join(', ')}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4 sm:p-5">
          <h3 className="font-semibold">{t('De_Augments')}</h3>
          <p className="mt-1 text-small text-text-muted">{t('De_AugmentsLead')}</p>
          <ul className="mt-3 space-y-3">
            {hero.augments.map(({ skill, what, share }) => (
              <li key={skill + what} className="flex items-center gap-3">
                <AbilityPicture ability={skill} />
                <span className="min-w-0 flex-1">
                  <strong className="block font-medium">{say(abilities[skill]?.name ?? skill, t.language)}</strong>
                  <span className="block text-small text-text-muted">{t(grows[what])}</span>
                </span>
                <span className="text-small text-text-muted tabular-nums">{share}%</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Gold({ value, was }: { value: number; was?: boolean }) {
  const { format } = useServer();
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 align-bottom font-semibold whitespace-nowrap tabular-nums',
        was && 'text-small font-normal text-text-subtle line-through',
      )}
    >
      {!was && <Icon name="coin" className="size-4 text-c-amber" />}
      {format.number(value)}
    </span>
  );
}

function Row({ step, place, bought, onToggle }: { step: Step; place: number; bought: boolean; onToggle: () => void }) {
  const t = useText();
  const { name: called, event, parts } = item(step.key);
  const name = say(called, t.language);
  const until = stages[step.stage - 1];
  return (
    <li
      className={cn('flex gap-3 px-4 py-4 transition-colors duration-180 sm:gap-4 sm:px-5', bought && 'bg-mint-tint')}
    >
      <button
        type="button"
        aria-pressed={bought}
        aria-label={`${t('De_Bought')}: ${name}`}
        title={t('De_Bought')}
        onClick={onToggle}
        className="icon-host relative grid size-11 shrink-0 place-items-center rounded-full border border-border-strong font-semibold tabular-nums transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-transparent aria-pressed:bg-mint-fill aria-pressed:text-brand-ink"
      >
        {bought ? <Icon name="check" /> : place}
      </button>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <ItemPicture item={step.key} />
          <strong className="font-semibold">{name}</strong>
          {event && <Badge tone="info">{t('De_Only')}</Badge>}
          <span className="ml-auto flex items-baseline gap-2">
            {step.pay < step.cost && <Gold value={step.cost} was />}
            <Gold value={step.pay} />
          </span>
        </div>
        <p>{reasons[step.key]?.[t.language]}</p>
        <p className="text-small text-text-muted">
          {t('De_Share', step.share, until ? say(until.name, t.language) : '')}
          {step.from.length > 0 &&
            `. ${t('De_Saved', step.from.map((key) => say(item(key).name, t.language)).join(', '))}`}
        </p>
        {parts.length > 0 && (
          <p className="text-caption text-text-subtle">{parts.map((part) => say(part.name, t.language)).join(' + ')}</p>
        )}
      </div>
    </li>
  );
}

function Small({
  item: key,
  title,
  reason,
  children,
}: {
  item: string;
  title?: string;
  reason?: string;
  children?: React.ReactNode;
}) {
  const t = useText();
  const { name, cost } = item(key);
  return (
    <li className="flex gap-3">
      <ItemPicture item={key} />
      <div className="min-w-0 flex-1">
        {title && <p className="text-small text-text-muted">{title}</p>}
        <p className="flex flex-wrap justify-between gap-x-3">
          <strong className="font-medium">{say(name, t.language)}</strong>
          <Gold value={cost} />
        </p>
        <p className="text-small text-text-muted">{reason}</p>
        {children}
      </div>
    </li>
  );
}
