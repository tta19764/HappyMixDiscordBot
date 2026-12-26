import type { MapLayout, PhasmoMap } from '@/api/generated';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { mapSizes } from './names';
import type { Way } from './plan';
import { stairSigns } from './plan';
import { factsOf, isFirst, places, type RoomKind, roomKinds, sizeLook } from './rooms';

/** The signs of the Phasmophobia pages: a color always comes with an icon and, near it, a name. */

const inks: Record<string, string> = {
  sky: 'text-c-sky',
  pink: 'text-c-pink',
  amber: 'text-c-amber',
  coral: 'text-c-coral',
  mint: 'text-c-mint',
  violet: 'text-c-violet',
  slate: 'text-c-slate',
};
export const ink = (color: string) => inks[color] ?? 'text-text-muted';

/** An icon on a tile of its color; a solid one is a thing on the plan. */
export const Sign = ({
  icon,
  color,
  solid,
  className,
}: {
  icon: IconName;
  /** A class like text-c-sky. */
  color: string;
  solid?: boolean;
  className?: string;
}) => (
  <span
    className={cn(
      'grid size-7 shrink-0 place-items-center rounded-control',
      color,
      solid ? 'bg-current' : 'bg-current/18',
      className,
    )}
  >
    <Icon name={icon} className={cn('size-4.5', solid && 'text-bg')} />
  </span>
);

export const KindSign = ({ kind, className }: { kind: RoomKind; className?: string }) => (
  <Sign icon={roomKinds[kind].icon} color={ink(roomKinds[kind].color)} className={className} />
);

/** What the colors of the rooms mean. */
export function Legend({ kinds, stairs, className }: { kinds: RoomKind[]; stairs?: Way; className?: string }) {
  const t = useText();
  return (
    <ul aria-label={t('Ph_Legend')} className={cn('flex flex-wrap gap-x-4 gap-y-2', className)}>
      {kinds.map((kind) => (
        <li key={kind} className="flex items-center gap-2 text-small text-text-muted">
          <KindSign kind={kind} className="size-6" />
          {t(roomKinds[kind].label)}
        </li>
      ))}
      {stairs && (
        <li className="flex items-center gap-2 text-small text-text-muted">
          <Sign solid icon={stairSigns[stairs].icon} color="text-text" className="size-6" />
          {t(stairSigns[stairs].label)}
        </li>
      )}
    </ul>
  );
}

/** One, two or three bars in the color of the size. */
export function SizeBars({ size }: { size: string }) {
  const { bars, color } = sizeLook(size);
  return (
    <span aria-hidden="true" className={cn('flex h-3.5 items-end gap-0.5', ink(color))}>
      {[1, 2, 3].map((bar) => (
        <span
          key={bar}
          className={cn('w-1 rounded-[1px] bg-current', bar > bars && 'opacity-25')}
          style={{ height: `${bar * 33}%` }}
        />
      ))}
    </span>
  );
}

export function SizeSign({ size }: { size: string }) {
  const t = useText();
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-small font-medium">
      <SizeBars size={size} />
      {t(mapSizes[size] ?? 'Ph_Size')}
    </span>
  );
}

/** The kind of place, the size, and whether it is a good one to begin with. */
export function MapTags({ map, layout }: { map: PhasmoMap; layout: MapLayout }) {
  const t = useText();
  const place = places[map.id];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-small text-text-muted">
      {place && (
        <span className="flex items-center gap-1.5">
          <Icon name={place.icon} className="size-4.5" />
          {t(place.label)}
        </span>
      )}
      <SizeSign size={layout.size} />
      {isFirst(map) && (
        <span title={t('Ph_FirstMapHelp')} className="flex">
          <Badge tone="good">{t('Ph_FirstMap')}</Badge>
        </span>
      )}
    </div>
  );
}

/** Rooms, floors and hiding spots as icons with numbers. */
export function MapFacts({ layout }: { layout: MapLayout }) {
  const t = useText();
  const { format } = useServer();
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
      {factsOf(layout).map(({ icon, label, value }) => (
        <li key={label} title={t(label)} className="flex items-center gap-1.5">
          <Icon name={icon} className="size-4.5 text-text-subtle" />
          <b className="font-semibold">{format.number(value)}</b>
          <span className="text-caption text-text-subtle">{t(label)}</span>
        </li>
      ))}
    </ul>
  );
}
