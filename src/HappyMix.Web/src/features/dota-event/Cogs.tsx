import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Field, inputClass } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { firstRun, heroes, heroOf, heroPicture, levels, type Run, rules, say, withOpened } from './event';
import {
  allPoints,
  cogsFor,
  cogTips,
  forCogs,
  nextStep,
  planFor,
  pointsFor,
  spentOn,
  stepWords,
  upgradeNames,
  type Way,
  waysOf,
  wayWords,
} from './upgrades';

interface Props {
  run: Run;
  onChange: (run: Run) => void;
}

/** Cogs: where they come from, what to spend them on, and a planner of upgrades. */
export function Cogs({ run, onChange }: Props) {
  const t = useText();
  const [form, , first] = rules.cogs;
  const earned = [
    ['De_CogsForm', `+${form}`],
    ['De_CogsStar', '+1'],
    ['De_CogsFirst', `+${first}`],
    ['De_CogsLevel', `+${rules.cogsMore[0]}%`],
    ['De_CogsParty', `+${rules.cogsMore[1]}%`],
  ] as const;
  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="p-4 sm:p-5">
          <h3 className="mb-3 font-semibold">{t('De_CogsTips')}</h3>
          <ol className="space-y-2.5">
            {cogTips.map((tip, index) => (
              <li key={tip.en} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-mint-tint text-caption font-semibold text-mint">
                  {index + 1}
                </span>
                {tip[t.language]}
              </li>
            ))}
          </ol>
        </Card>
        <Card className="p-4 sm:p-5">
          <h3 className="mb-3 font-semibold">{t('De_Cogs')}</h3>
          <dl className="space-y-2">
            {earned.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-4">
                <dt className="text-text-muted">{t(key)}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
      <Planner run={run} onChange={onChange} />
      <ToOpen run={run} onChange={onChange} />
    </div>
  );
}

function Planner({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const spent = spentOn(run.points);
  const [cogs, setCogs] = useState(() => (spent > 0 ? String(cogsFor(spent)) : ''));
  const hero = heroOf(run.hero);
  const build = hero[run.level];
  const budget = pointsFor(Number(cogs) || 0);
  const next = nextStep(build, run.points);
  const way = next && waysOf[next.way];
  const step = next && way?.steps[next.step];
  return (
    <Card>
      <div className="space-y-4 p-4 sm:p-5">
        <div>
          <h3 className="text-heading font-semibold">{t('De_Planner')}</h3>
          <p className="mt-1 text-small text-text-muted">{t('De_PlannerLead')}</p>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label={t('De_MyCogs')} hint={t('De_MyCogsHint', t.count('De_Points', budget))}>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={cogsFor(allPoints)}
              value={cogs}
              onChange={(event) => setCogs(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={t('De_Hero')}>
            <select
              value={run.hero}
              onChange={(event) => onChange({ ...run, hero: event.target.value })}
              className={inputClass}
            >
              {heroes.map(({ key, name }) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            disabled={budget === 0}
            onClick={() => onChange({ ...run, points: planFor(build, budget) })}
          >
            {t('De_Fill', hero.name)}
          </Button>
          {spent > 0 && <Button onClick={() => onChange({ ...run, points: firstRun.points })}>{t('De_Clear')}</Button>}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2" aria-live="polite">
          <Fact label={t('De_Spent')}>
            {t.count('De_Points', spent)} · {t.count('De_Price', cogsFor(spent), format.number(cogsFor(spent)))}
          </Fact>
          {spent < allPoints && (
            <Fact label={t('De_NextPoint')}>{t.count('De_Price', cogsFor(spent + 1) - cogsFor(spent))}</Fact>
          )}
          {budget > spent && <Fact label={t('De_Free_Points')}>{t.count('De_Points', budget - spent)}</Fact>}
        </dl>
        {spent > budget && cogs !== '' && (
          <p className="text-small text-warn">
            {t(
              'De_OverSpent',
              t.count(
                'De_Price',
                cogsFor(spent) - (Number(cogs) || 0),
                format.number(cogsFor(spent) - (Number(cogs) || 0)),
              ),
            )}
          </p>
        )}
        {next && way && step && (
          <p className="rounded-control bg-mint-tint px-3.5 py-2.5">
            <strong className="font-semibold text-mint">{t('De_NextStep')}: </strong>
            {t(
              'De_NextStepText',
              say(way.name, t.language),
              next.step + 1,
              stepWords(step, t.language),
              next.share,
              hero.name,
            )}
          </p>
        )}
      </div>
      <ul className="grid border-t border-border lg:grid-cols-2">
        {waysOf.map((one, index) => (
          <Path
            key={one.key}
            way={one}
            open={run.points[index] ?? 0}
            onChange={(open) =>
              onChange({ ...run, points: run.points.map((old, place) => (place === index ? open : old)) })
            }
          />
        ))}
      </ul>
    </Card>
  );
}

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <dt className="text-small text-text-muted">{label}</dt>
    <dd className="font-semibold tabular-nums">{children}</dd>
  </div>
);

/** One way to spend points: eight steps, each needs the one before. */
function Path({ way, open, onChange }: { way: Way; open: number; onChange: (open: number) => void }) {
  const t = useText();
  const name = say(way.name, t.language);
  return (
    <li className="border-b border-border p-4 sm:p-5 lg:odd:border-r">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="font-semibold">{name}</h4>
        <span className="text-small text-text-muted tabular-nums">{t('De_Steps', open, way.steps.length)}</span>
      </div>
      <p className="mt-1 text-small text-text-muted">{wayWords[way.key]?.[t.language]}</p>
      <ol className="mt-3 space-y-1">
        {way.steps.map((step, index) => {
          const has = index < open;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same upgrade comes several times, always in this order.
            <li key={index}>
              <button
                type="button"
                aria-pressed={has}
                aria-label={`${name}, ${t('De_Step', index + 1)}: ${stepWords(step, t.language)}`}
                title={say(upgradeNames[step.type] ?? '', t.language)}
                // Pressing the last open step closes it.
                onClick={() => onChange(index + 1 === open ? index : index + 1)}
                className={cn(
                  'flex min-h-9 w-full items-center gap-3 rounded-control border border-transparent px-2 text-left text-small transition-colors duration-120 hover:border-border-hover max-md:min-h-11',
                  has ? 'bg-mint-tint' : 'text-text-muted',
                )}
              >
                <span
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full border border-border-strong text-caption tabular-nums',
                    has && 'border-transparent bg-mint-fill text-brand-ink',
                  )}
                >
                  {has ? <Icon name="check" className="size-3.5" /> : index + 1}
                </span>
                <span className="min-w-0 flex-1">{stepWords(step, t.language)}</span>
                <span className="text-caption whitespace-nowrap text-text-subtle tabular-nums">
                  {t.count('De_Points', step.cost)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </li>
  );
}

function ToOpen({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card className="p-4 sm:p-5">
      <h3 className="font-semibold">{t('De_ToOpen')}</h3>
      <p className="mt-1 text-small text-text-muted">{t('De_ToOpenLead', say(levels[run.level], t.language))}</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {forCogs(run.level).map((hero) => {
          const have = run.opened.includes(hero.key);
          return (
            <li key={hero.key} className="min-w-0">
              <button
                type="button"
                aria-pressed={have}
                aria-label={`${t('De_Have')}: ${hero.name}`}
                onClick={() => onChange(withOpened(run, hero.key))}
                className="flex min-h-14 w-full items-center gap-3 rounded-control border border-border px-3 text-left transition-colors duration-120 hover:border-border-hover aria-pressed:border-transparent aria-pressed:bg-mint-tint"
              >
                <Pick name={hero.name} url={heroPicture(hero.key)} className="h-8 w-14" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{hero.name}</span>
                  <span className="block text-caption text-text-muted tabular-nums">
                    {t('De_Won', format.number(hero[run.level].winRate))}
                  </span>
                </span>
                {have ? <Badge tone="good">{t('De_HaveHero')}</Badge> : <Badge>{t.count('De_Price', hero.cogs)}</Badge>}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
