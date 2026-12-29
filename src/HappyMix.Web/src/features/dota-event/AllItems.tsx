import { useState } from 'react';
import { useText } from '@/lib/useText';
import { Check, Empty, Segments } from '@/plan/parts';
import { anyItem, itemKinds, itemsBy } from './assembly';
import { heroOf, item, type Run, say } from './event';
import { Gold, ItemButton, ItemPicture, Search } from './parts';

/** Every item of the event as a tile; a press opens what it is built of and what it goes into. */
export function AllItems({ run }: { run: Run }) {
  const t = useText();
  const [filter, setFilter] = useState(anyItem);
  const found = itemsBy(filter);
  const bought = run.bought[run.hero] ?? [];
  return (
    <div className="space-y-4">
      <p className="max-w-prose text-text-muted">{t('De_ItemsLead')}</p>
      <div className="grid items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <Search
          label={t('De_FindItem')}
          value={filter.search}
          onChange={(search) => setFilter({ ...filter, search })}
        />
        <Segments
          fill
          label={t('De_ItemKind')}
          value={filter.kind}
          options={[
            { value: 'all' as const, label: t('De_ItemsAll') },
            ...itemKinds.map((kind) => ({ value: kind, label: t(`De_Item_${kind}`) })),
          ]}
          onChange={(kind) => setFilter({ ...filter, kind })}
        />
        <Check
          label={t('De_ItemsFor', heroOf(run.hero).name)}
          checked={filter.hero !== null}
          onChange={(event) => setFilter({ ...filter, hero: event.target.checked ? run.hero : null })}
        />
      </div>
      {found.length === 0 && <Empty title={t('De_NoItem')} body={t('De_NoHeroBody')} />}
      {found.map(({ kind, keys }) => (
        <section key={kind} className="space-y-3">
          <h3 className="flex items-baseline gap-2 text-heading font-semibold">
            {t(`De_Item_${kind}`)}
            <span className="text-small font-normal text-text-muted tabular-nums">{keys.length}</span>
          </h3>
          <ul
            aria-label={t(`De_Item_${kind}`)}
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          >
            {keys.map((key) => (
              <li key={key} className="flex">
                <ItemButton
                  item={key}
                  className="flex min-h-16 w-full min-w-0 shrink items-center gap-2.5 rounded-control border border-border bg-surface p-2 text-left hover:border-border-hover hover:opacity-100 data-had:border-transparent data-had:bg-mint-tint"
                  had={bought.includes(key)}
                >
                  <ItemPicture item={key} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-small leading-tight font-medium">
                      {say(item(key).name, t.language)}
                    </span>
                    <span className="block text-small">
                      <Gold value={item(key).cost} />
                    </span>
                  </span>
                </ItemButton>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
