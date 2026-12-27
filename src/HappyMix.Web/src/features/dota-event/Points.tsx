import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { inputClass } from '@/plan/parts';
import { allPoints, levels, say, type Way, waysOf, withPoints } from './event';
import { type HeroProps, Points } from './parts';
import { adviceFor, givenBy } from './upgrades';

/** How many points one has, and right under it what to take for them. */
export function Bonuses({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const { layout, left, next, guessed } = adviceFor(hero[run.level], run.points);
  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div>
        <h3 className="text-heading font-semibold">{t('De_Bonuses')}</h3>
        <p className="mt-1 text-small text-text-muted">
          {t('De_BonusesLead', hero.name, say(levels[run.level], t.language))}
        </p>
      </div>
      <div className="grid items-center gap-x-6 gap-y-3 md:grid-cols-2">
        <Amount value={run.points} onChange={(points) => onChange(withPoints(run, points))} />
        <div aria-live="polite" className="space-y-1 rounded-control bg-surface-2 p-3 text-small">
          {next ? (
            <p>
              <strong className="font-semibold">{t.count('De_WithMore', next.points)}:</strong>{' '}
              {givenBy(next.steps, t.language).join(' · ')}
            </p>
          ) : (
            <p className="font-medium">{t('De_BonusAll')}</p>
          )}
          {left > 0 && (
            <p className="text-text-muted">
              {t('De_BonusLeft')}: <Points value={left} />
            </p>
          )}
        </div>
      </div>
      <p className="text-small text-text-muted">{t('De_BonusSteps')}</p>
      <ul aria-label={t('De_Bonuses')} className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        {waysOf.map((way, index) => (
          <Path key={way.key} way={way} count={layout[index] ?? 0} />
        ))}
      </ul>
      {guessed && <p className="text-small text-text-muted">{t('De_BonusUnknown')}</p>}
    </Card>
  );
}

function Amount({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const t = useText();
  // While one types, the field may be empty.
  const [typed, setTyped] = useState<string>();
  return (
    <div className="space-y-1.5">
      <label htmlFor="bonus-points" className="block text-small font-medium">
        {t('De_BonusPoints')}
      </label>
      <div className="flex items-center gap-2">
        <IconButton label={t('De_BonusLess')} disabled={value === 0} onClick={() => onChange(value - 1)}>
          <Icon name="minus" />
        </IconButton>
        <div className="relative w-28">
          <Icon
            name="points"
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-c-violet"
          />
          <input
            id="bonus-points"
            inputMode="numeric"
            autoComplete="off"
            aria-describedby="bonus-points-hint"
            value={typed ?? value}
            onFocus={(event) => event.target.select()}
            onChange={({ target }) => {
              const digits = target.value.replace(/\D/g, '');
              setTyped(digits && String(Math.min(allPoints, Number(digits))));
              onChange(Number(digits));
            }}
            onBlur={() => setTyped(undefined)}
            className={cn(inputClass, 'pl-10 font-semibold tabular-nums')}
          />
        </div>
        <IconButton label={t('De_BonusMore')} disabled={value === allPoints} onClick={() => onChange(value + 1)}>
          <Icon name="plus" />
        </IconButton>
        <span className="text-small text-text-muted tabular-nums">{t('De_BonusOf', allPoints)}</span>
      </div>
      <p id="bonus-points-hint" className="text-small text-text-muted">
        {t('De_BonusPointsHint')}
      </p>
    </div>
  );
}

/** One way to spend points: what to take is bright, and its sum is under it. */
function Path({ way: { name, steps }, count }: { way: Way; count: number }) {
  const t = useText();
  const taken = steps.slice(0, count);
  return (
    <li className="min-w-0 space-y-1.5">
      <div className="flex min-h-6 items-baseline justify-between gap-3">
        <h4 className={cn('font-semibold', count === 0 && 'text-text-muted')}>{say(name, t.language)}</h4>
        {count > 0 && (
          <span className="text-small">
            <Points value={taken.reduce((sum, { cost }) => sum + cost, 0)} />
          </span>
        )}
      </div>
      <div role="img" aria-label={t('De_Steps', count, steps.length)} className="flex gap-1">
        {steps.map((step, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the same upgrade comes several times, always in this order.
            key={index}
            title={givenBy([step], t.language)[0]}
            className={cn(
              'grid h-7 min-w-0 flex-1 place-items-center rounded-[4px] border text-caption tabular-nums transition-colors duration-120',
              index < count
                ? 'border-transparent bg-mint-fill font-semibold text-brand-ink'
                : 'border-border text-text-subtle',
            )}
          >
            {step.cost}
          </span>
        ))}
      </div>
      {count > 0 && <p className="text-small text-text-muted">{givenBy(taken, t.language).join(' · ')}</p>}
    </li>
  );
}
