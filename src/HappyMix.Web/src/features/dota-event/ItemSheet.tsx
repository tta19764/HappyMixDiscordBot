import type { ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { buildWith, goesInto } from './advice';
import { besides, counted, givesOf, into, later, recipeOf, times } from './assembly';
import { heroes, heroOf, heroPicture, item, type Run, reasons, say, withBought } from './event';
import { Gold, ItemButton, ItemPicture } from './parts';

/** The window about an item: what it gives, what it is built of and what it goes into. Each step leaves a way back. */
export function ItemSheet({
  path,
  setPath,
  run,
  onChange,
}: {
  path: string[];
  setPath: (path: string[]) => void;
  run: Run;
  onChange: (run: Run) => void;
}) {
  const t = useText();
  const key = path.at(-1);
  return (
    <Sheet
      open={key !== undefined}
      onOpenChange={(open) => !open && setPath([])}
      title={key ? say(item(key).name, t.language) : ''}
      step={path.length}
    >
      {key && (
        <div key={key} className="space-y-5">
          {path.length > 1 && (
            <Button onClick={() => setPath(path.slice(0, -1))}>
              <Icon name="chevron" className="rotate-90" />
              {t('Plan_Back')}
            </Button>
          )}
          <About item={key} run={run} onChange={onChange} />
        </div>
      )}
    </Sheet>
  );
}

const Fact = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2">
    <h3 className="text-small font-semibold text-text-muted">{title}</h3>
    {children}
  </section>
);

function About({ item: key, run, onChange }: { item: string; run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  const { format } = useServer();
  const { name, cost, event, parts, by, to = [] } = item(key);
  const nameOf = (one: string) => say(item(one).name, t.language);
  const gives = givesOf(key, t.language, format.number);
  const whole = into(key);
  const recipe = recipeOf(key);
  const build = buildWith(heroOf(run.hero), run);
  const wanted = build.items.some((step) => step.item === key);
  const goal = goesInto(key, build);
  const had = (run.bought[run.hero] ?? []).includes(key);
  return (
    <>
      <div className="flex items-center gap-4">
        <ItemPicture item={key} className="h-16 w-22" />
        <div className="min-w-0 space-y-1.5">
          <Gold value={cost} />
          {event && (
            <p>
              <Badge tone="info">{t('De_Only')}</Badge>
            </p>
          )}
          {(wanted || goal) && (
            <p className="text-small text-mint">{goal ? t('De_ForBuild', nameOf(goal)) : t('De_InBuild')}</p>
          )}
        </div>
      </div>
      {reasons[key] && <p>{reasons[key][t.language]}</p>}
      {gives.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {gives.map((one) => (
            <li key={one}>
              <Badge>{one}</Badge>
            </li>
          ))}
        </ul>
      )}
      <Button
        className="w-full"
        variant={had ? undefined : 'primary'}
        aria-pressed={had}
        aria-label={`${t('De_Have')}: ${say(name, t.language)}`}
        onClick={() => onChange(withBought(run, key))}
      >
        <Icon name={had ? 'check' : 'plus'} />
        {t('De_Have')}
      </Button>
      {parts.length > 0 && (
        <Fact title={t('De_BuiltOf')}>
          <ul aria-label={t('De_BuiltOf')} className="space-y-1.5">
            {counted(parts).map(({ key: part, count }) => (
              <Line
                key={part}
                item={part}
                name={times(item(part).name, count, t.language)}
                cost={item(part).cost * count}
              />
            ))}
            {recipe > 0 && (
              <li className="flex min-h-11 items-center justify-between gap-3 px-3 text-text-muted">
                {t('De_Recipe')}
                <Gold value={recipe} />
              </li>
            )}
          </ul>
        </Fact>
      )}
      <Fact title={t('De_GoesInto')}>
        {whole.length === 0 && <p>{t('De_GoesNowhere')}</p>}
        <ul aria-label={t('De_GoesInto')} className="space-y-1.5">
          {whole.map((one) => {
            const more = besides(one, key).map((part) => times(item(part.key).name, part.count, t.language));
            const further = later(one);
            return (
              <Line key={one} item={one} name={nameOf(one)} cost={item(one).cost}>
                <span className="block">
                  {more.length > 0 ? t('De_Besides', more.join(', ')) : t('De_BesidesRecipe')}
                </span>
                {further.length > 0 && <span className="block">{t('De_Later', further.map(nameOf).join(', '))}</span>}
              </Line>
            );
          })}
        </ul>
      </Fact>
      {by.length > 0 && (
        <Fact title={t('De_ItemWinners')}>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
            {by.map(([hero, share]) => (
              <li key={hero} className="flex items-center gap-2 text-small">
                <Pick name={heroOf(hero).name} url={heroPicture(hero)} />
                <span className="min-w-0 flex-1 truncate">{heroOf(hero).name}</span>
                <span className="text-text-muted tabular-nums">{format.number(share)}%</span>
              </li>
            ))}
          </ul>
        </Fact>
      )}
      {to.length > 0 && (
        <Fact title={t('De_ItemShop')}>
          {to.length === heroes.length ? (
            <p>{t('De_ItemShopAll')}</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {to.map((hero) => (
                <li key={hero}>
                  <Pick name={heroOf(hero).name} url={heroPicture(hero)} className="h-8 w-14" />
                  <span className="sr-only">{heroOf(hero).name}</span>
                </li>
              ))}
            </ul>
          )}
        </Fact>
      )}
    </>
  );
}

/** Another item to go to, and what matters about it here. */
const Line = ({
  item: key,
  name,
  cost,
  children,
}: {
  item: string;
  name: string;
  cost: number;
  children?: ReactNode;
}) => (
  <li>
    <ItemButton
      item={key}
      className="flex min-h-14 w-full items-center gap-3 rounded-control border border-border px-3 py-2 text-left hover:border-border-hover hover:bg-hover hover:opacity-100"
    >
      <ItemPicture item={key} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{name}</span>
        {children && <span className="block text-caption text-text-muted">{children}</span>}
      </span>
      <Gold value={cost} />
    </ItemButton>
  </li>
);
