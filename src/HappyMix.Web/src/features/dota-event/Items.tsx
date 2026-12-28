import { useState } from 'react';
import { Fold } from '@/admin/parts';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { buildWith, carried, firstBuys, itemsNext, itemsToAdd, places, swapsFor, type Wanted } from './advice';
import { goldOfRun, item, reasons, say, stages, troubles, withBought } from './event';
import { Chooser, Drop, Gold, Have, type HeroProps, ItemPicture, Options, Raised } from './parts';

const shown = 3;

/** The items: the next ones first, then what is already bought. */
export function Items({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const { format } = useServer();
  const [all, setAll] = useState(false);
  const build = buildWith(hero, run);
  const bought = run.bought[hero.key] ?? [];
  const next = itemsNext(build, bought);
  const first = firstBuys(build, bought);
  const swaps = swapsFor(build, bought);
  const owned = carried(bought);
  const buy = (key: string) => onChange(withBought(run, key));
  return (
    <div className="min-w-0 space-y-5">
      <Card>
        <div className="border-b border-border px-4 py-3 sm:px-5">
          <h3 className="text-heading font-semibold">{t('De_ItemsNext')}</h3>
          <p className="mt-1 text-small text-text-muted">{t('De_TooMuch', format.number(goldOfRun))}</p>
        </div>
        {next.length === 0 && (
          <p className="px-4 py-5 font-medium sm:px-5">
            {t(build.items.some((step) => !bought.includes(step.item)) ? 'De_NoPlace' : 'De_BuildDone')}
          </p>
        )}
        <ol aria-label={t('De_ItemsNext')} className="divide-y divide-border">
          {next.slice(0, all ? next.length : shown).map((one, index) => (
            <Row key={one.key} wanted={one} first={index === 0} onBuy={() => buy(one.key)} />
          ))}
        </ol>
        {!all && next.length > shown && (
          <div className="border-t border-border p-3">
            <Button className="w-full" onClick={() => setAll(true)}>
              {t('De_ShowAll', next.length)}
            </Button>
          </div>
        )}
      </Card>
      <Card className="space-y-3 p-4 sm:p-5">
        <h3 className="flex items-baseline justify-between gap-3 font-semibold">
          {t('De_YouHave')}
          <span className="text-small font-normal text-text-muted tabular-nums">
            {t('De_Steps', owned.length, places)}
          </span>
        </h3>
        {bought.length === 0 && <p className="text-small text-text-muted">{t('De_NothingYet')}</p>}
        <ul aria-label={`${t('De_YouHave')}: ${t('De_MyItems')}`} className="flex flex-wrap gap-2">
          {owned.map((key) => (
            <li key={key} className="flex items-center gap-2 rounded-control bg-mint-tint pl-2 text-small font-medium">
              <ItemPicture item={key} />
              {say(item(key).name, t.language)}
              <Drop name={say(item(key).name, t.language)} onClick={() => buy(key)} />
            </li>
          ))}
        </ul>
        <Chooser title={t('De_OtherItem')} find={t('De_FindItem')}>
          {(search, close) => (
            <Options
              options={itemsToAdd(run, search)
                .map((key) => ({
                  key,
                  name: say(item(key).name, t.language),
                  text: reasons[key]?.[t.language],
                  picture: <ItemPicture item={key} />,
                  aside: <Gold value={item(key).cost} />,
                }))
                .sort((a, b) => a.name.localeCompare(b.name))}
              onChoose={(key) => {
                buy(key);
                close();
              }}
            />
          )}
        </Chooser>
      </Card>
      {first.length > 0 && (
        <Card className="p-4 sm:p-5">
          <h3 className="font-semibold">{t('De_Start')}</h3>
          <p className="mt-1 text-small text-text-muted">{t('De_StartLead')}</p>
          <ul aria-label={t('De_Start')} className="mt-3 space-y-3">
            {first.map(({ key, into }) => (
              <Small
                key={key}
                item={key}
                note={into && t('De_Into', say(item(into).name, t.language))}
                onBuy={() => buy(key)}
              />
            ))}
          </ul>
        </Card>
      )}
      {swaps.length > 0 && (
        <Fold title={t('De_Swaps')}>
          <ul aria-label={t('De_Swaps')} className="space-y-3">
            {swaps.map(({ trouble, key }) => (
              <Small key={trouble} item={key} title={t(troubles[trouble])} onBuy={() => buy(key)} />
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}

function Row({ wanted, first, onBuy }: { wanted: Wanted; first: boolean; onBuy: () => void }) {
  const t = useText();
  const { key, cost, pay, from, instead, share, usual, by = [], stage } = wanted;
  const { name: called, event, parts } = item(key);
  const name = say(called, t.language);
  const until = say(stages[stage - 1]?.name ?? '', t.language);
  return (
    <li className={cn('flex gap-3 px-4 py-4 sm:gap-4 sm:px-5', first && 'bg-surface-2')}>
      <ItemPicture item={key} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong className="font-semibold">{name}</strong>
          {first && <Badge tone="good">{t('De_NowThis')}</Badge>}
          {event && <Badge tone="info">{t('De_Only')}</Badge>}
          <span className="flex items-baseline gap-2">
            {pay < cost && <Gold value={cost} was />}
            <Gold value={pay} />
          </span>
        </div>
        <p>{reasons[key]?.[t.language]}</p>
        {from.length > 0 && (
          <p className="text-small text-mint">
            {t('De_Saved', from.map((one) => say(item(one).name, t.language)).join(', '))}
          </p>
        )}
        {instead && <p className="text-small text-mint">{t('De_Instead', say(item(instead).name, t.language))}</p>}
        <Raised thing={wanted} />
        <p className="text-small text-text-muted">
          {by.length > 0 ? t('De_By', until) : t(usual === undefined ? 'De_Share' : 'De_ShareYours', share, until)}
        </p>
        {parts.length > 0 && (
          <p className="text-caption text-text-subtle">{parts.map((part) => say(part.name, t.language)).join(' + ')}</p>
        )}
      </div>
      <Have name={name} onClick={onBuy} />
    </li>
  );
}

function Small({ item: key, title, note, onBuy }: { item: string; title?: string; note?: string; onBuy: () => void }) {
  const t = useText();
  const name = say(item(key).name, t.language);
  return (
    <li className="flex gap-3">
      <ItemPicture item={key} />
      <div className="min-w-0 flex-1">
        {title && <p className="text-small text-text-muted">{title}</p>}
        <p className="flex flex-wrap gap-x-3">
          <strong className="font-medium">{name}</strong>
          <Gold value={item(key).cost} />
        </p>
        <p className="text-small text-text-muted">{reasons[key]?.[t.language]}</p>
        {note && <p className="text-caption text-mint">{note}</p>}
      </div>
      <Have name={name} onClick={onBuy} />
    </li>
  );
}
