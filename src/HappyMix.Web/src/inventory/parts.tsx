import type { InventoryCurrency, SteamItem } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { cn } from '@/lib/cn';
import { useServer } from '@/shell/ServerContext';

/** Amounts in one currency: whole ones for sums, exact ones for a price. */
export function useMoney(currency: InventoryCurrency) {
  const { format } = useServer();
  const code = currency.toUpperCase();
  return {
    sum: (value: number) =>
      value < 100 && !Number.isInteger(value) ? format.price(value, code) : format.money(value, code),
    price: (value: number) => format.price(value, code),
    priceChange: (value: number) => format.price(value, code, true),
    change: (value: number) => format.money(value, code, true),
  };
}

/** A float short enough for a list. The best ones differ only far behind the point. */
export const floatText = (wear: number) => wear.toFixed(wear < 0.001 ? 6 : 4);

/** Steam's pictures have clear backgrounds and different shapes, so they are fitted whole. The line is the rarity. */
export const ItemPicture = ({
  item,
  className,
}: {
  item: { imageUrl: string | null; color?: string | null };
  className?: string;
}) => (
  <span
    className={cn('relative grid shrink-0 place-items-center overflow-hidden bg-surface-2 text-text-subtle', className)}
  >
    {item.imageUrl ? (
      <img
        src={item.imageUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className="absolute inset-0 size-full object-contain p-1.5"
      />
    ) : (
      <Icon name="backpack" />
    )}
    {item.color && (
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-0.75"
        style={{ backgroundColor: `#${item.color}` }}
      />
    )}
  </span>
);

export const marketLink = (item: Pick<SteamItem, 'url' | 'name'>, className?: string) => (
  <a href={item.url} target="_blank" rel="noreferrer" className={cn('hover:underline', className)}>
    {item.name}
  </a>
);

export function Change({
  value,
  money,
  label,
}: {
  value: number | null;
  money: (value: number) => string;
  label: string;
}) {
  return (
    <span className="flex flex-1 flex-col rounded-control border border-border px-3 py-1.5">
      <span className="text-caption text-text-subtle">{label}</span>
      <span
        className={cn(
          'font-semibold tabular-nums',
          value ? (value > 0 ? 'text-mint' : 'text-danger') : 'text-text-muted',
        )}
      >
        {value === null ? '—' : money(value)}
      </span>
    </span>
  );
}
