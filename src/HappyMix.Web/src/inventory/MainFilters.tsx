import { useState } from 'react';
import type { InventoryCurrency, ItemFacet, ItemFacetValue } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { type ItemChoice, mainFilters, tagsOf, toggleTag } from './filter';
import { useMoney } from './parts';

interface Props {
  facets: ItemFacet[];
  choice: ItemChoice;
  change: (next: ItemChoice) => void;
  picker?: boolean;
  currency: InventoryCurrency;
}

const shown = 12;
const raised =
  'border-border-strong transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:bg-surface-2';

/** What a game's items are known by: weapon types, wear and rarity in CS2; heroes and rarity in Dota 2. */
export function MainFilters({ facets, choice, change, picker, currency }: Props) {
  const { game } = choice;
  if (!game) return null;
  const [pictured, ...rows] = mainFilters[game].flatMap((category) =>
    facets.filter((facet) => facet.category === category),
  );
  if (!pictured) return null;
  const picked = tagsOf(choice);
  const is = (facet: ItemFacet, { value }: ItemFacetValue) => picked.includes(`${facet.category}:${value}`);
  const press = (facet: ItemFacet, { value }: ItemFacetValue) =>
    change(toggleTag(choice, game, `${facet.category}:${value}`));
  return (
    <Card className="mb-4 space-y-4 p-4">
      <Pictures facet={pictured} is={is} press={press} currency={picker ? undefined : currency} />
      {rows.map((facet) => (
        <fieldset key={facet.category} className="min-w-0">
          <legend className="mb-2 text-small font-medium text-text-muted">{facet.label}</legend>
          <div className="no-scrollbar flex gap-2 overflow-x-auto md:flex-wrap">
            {facet.values.map((value) => (
              <button
                key={value.value}
                type="button"
                aria-pressed={is(facet, value)}
                onClick={() => press(facet, value)}
                className={cn(
                  'flex min-h-9.5 shrink-0 items-center gap-2 rounded-control border px-3 text-small font-medium whitespace-nowrap max-md:min-h-11 md:grow',
                  raised,
                )}
              >
                {value.color && (
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-[2px]"
                    style={{ backgroundColor: `#${value.color}` }}
                  />
                )}
                {value.label}
                <span className="ml-auto font-normal text-text-subtle tabular-nums">{value.count}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </Card>
  );
}

function Pictures({
  facet,
  is,
  press,
  currency,
}: {
  facet: ItemFacet;
  is: (facet: ItemFacet, value: ItemFacetValue) => boolean;
  press: (facet: ItemFacet, value: ItemFacetValue) => void;
  /** Also say what they are worth. */
  currency?: InventoryCurrency;
}) {
  const t = useText();
  const { format } = useServer();
  const money = useMoney(currency ?? 'usd');
  const [all, setAll] = useState(false);
  const portraits = facet.category === 'Hero';
  // The most valuable first; the known items of an alert by name.
  const values = currency ? [...facet.values].sort((a, b) => b.total - a.total || b.count - a.count) : facet.values;
  // A button to show two more would take their place.
  const long = values.length > shown + 3;
  const visible = all || !long ? values : values.filter((value, index) => index < shown || is(facet, value));
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-small font-medium text-text-muted">{facet.label}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
        {visible.map((value) => (
          <button
            key={value.value}
            type="button"
            aria-pressed={is(facet, value)}
            onClick={() => press(facet, value)}
            className={cn('flex min-w-0 items-center gap-2.5 overflow-hidden rounded-control border text-left', raised)}
          >
            <span
              className={cn(
                'relative grid h-12 shrink-0 place-items-center overflow-hidden bg-surface-2 text-text-subtle',
                portraits ? 'aspect-video max-md:h-9' : 'w-14',
              )}
            >
              <Icon name="backpack" />
              {value.imageUrl && (
                <img
                  src={value.imageUrl}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className={cn(
                    'absolute inset-0 size-full bg-surface-2',
                    portraits ? 'object-cover' : 'object-contain p-1',
                  )}
                />
              )}
            </span>
            <span className="min-w-0 flex-1 py-1 pr-2">
              <span className="block truncate text-small font-medium">{value.label}</span>
              <span className="block truncate text-caption text-text-subtle tabular-nums">
                {format.number(value.count)}
                {currency && value.total > 0 && ` · ${money.sum(value.total)}`}
              </span>
            </span>
          </button>
        ))}
      </div>
      {long && (
        <Button className="mt-2 w-full" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('Inv_Fewer') : t('Inv_AllOf', format.number(values.length))}
          <Icon name="chevron" className={cn(all && 'rotate-180')} />
        </Button>
      )}
    </fieldset>
  );
}
