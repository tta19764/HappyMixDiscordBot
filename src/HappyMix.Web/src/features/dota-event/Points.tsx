import { Fold } from '@/admin/parts';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { firstRun, say, withPoints } from './event';
import { Have, type HeroProps, Points } from './parts';
import { spentOn, stepsNext, stepWords, upgradeNames, type Way, waysOf, wayWords } from './upgrades';

/** The upgrades that points open: the next ones first, all of them folded. */
export function Upgrades({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const next = stepsNext(hero[run.level], run.points, 3);
  const spent = spentOn(run.points);
  return (
    <div className="space-y-5">
      <Card className="space-y-3 p-4 sm:p-5">
        <div>
          <h3 className="flex flex-wrap items-baseline justify-between gap-x-4 text-heading font-semibold">
            {t('De_UpgradesNext')}
            {spent > 0 && (
              <span className="text-small font-normal text-text-muted">
                {t('De_Marked')}: <Points value={spent} />
              </span>
            )}
          </h3>
          <p className="mt-1 text-small text-text-muted">{t('De_UpgradesLead')}</p>
        </div>
        {next.length === 0 && <p className="font-medium">{t('De_HaveAll')}</p>}
        <ol aria-label={t('De_UpgradesNext')} className="grid gap-3 md:grid-cols-3">
          {next.map(({ way, step, points, share }) => {
            const found = waysOf[way];
            const one = found?.steps[step];
            if (!found || !one) return null;
            const place = `${say(found.name, t.language)}, ${t('De_Step', step + 1)}`;
            return (
              <li key={`${way}-${step}`} className="flex gap-3 rounded-control bg-surface-2 p-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <strong className="block font-medium">{stepWords(one, t.language)}</strong>
                  <p className="text-small text-text-muted">{place}</p>
                  <p className="flex flex-wrap gap-x-3 text-small">
                    <Points value={points} />
                    <span className="text-text-muted">{t('De_Taken', share)}</span>
                  </p>
                </div>
                <Have name={place} onClick={() => onChange(withPoints(run, way, step + 1))} />
              </li>
            );
          })}
        </ol>
      </Card>
      <Fold title={t('De_AllUpgrades')}>
        <p className="text-small text-text-muted">{t('De_AllUpgradesLead')}</p>
        {spent > 0 && (
          <Button className="mt-3" onClick={() => onChange({ ...run, points: firstRun.points })}>
            {t('De_Clear')}
          </Button>
        )}
        <ul className="mt-3 grid gap-x-6 gap-y-5 lg:grid-cols-2">
          {waysOf.map((one, index) => (
            <Path
              key={one.key}
              way={one}
              open={run.points[index] ?? 0}
              onPress={(step) => onChange(withPoints(run, index, step))}
            />
          ))}
        </ul>
      </Fold>
    </div>
  );
}

/** One way to spend points: eight steps, each needs the one before. */
function Path({ way, open, onPress }: { way: Way; open: number; onPress: (step: number) => void }) {
  const t = useText();
  const name = say(way.name, t.language);
  return (
    <li>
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
                onClick={() => onPress(index + 1)}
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
                <span className="text-caption">
                  <Points value={step.cost} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </li>
  );
}
