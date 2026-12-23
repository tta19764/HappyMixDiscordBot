import type { CSSProperties } from 'react';
import type { RoleBadge } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useOthersLooks } from '@/looks/worn';
import { useServer } from '@/shell/ServerContext';

/** The role's color in Discord. */
export const RoleDot = ({ color, className }: { color: string | null; className?: string }) => (
  <span
    aria-hidden="true"
    className={cn('size-2.5 shrink-0 rounded-full bg-text-subtle', className)}
    style={color ? { background: color } : undefined}
  />
);

/** The classes of a label's or paid role's look. Someone who hides other people's looks sees these plain too. */
export const useRoleLook = () => {
  const on = useOthersLooks();
  return (look: string | null | undefined) => on && look && `role-look role-look-${look} look-move`;
};

/** A role as a chip, dressed if it is a label or paid for. */
export function RoleChip({
  as: Tag = 'span',
  name,
  color,
  look,
  className,
}: {
  as?: 'span' | 'li';
  name: string;
  color: string | null;
  look: string | null;
  className?: string;
}) {
  const dress = useRoleLook();
  return (
    <Tag
      className={cn(
        'flex max-w-48 items-center gap-1.5 rounded-control border border-border px-1.5 py-px text-caption font-medium',
        dress(look),
        className,
      )}
      style={color ? ({ '--role': color } as CSSProperties) : undefined}
    >
      <RoleDot color={color} className="size-2" />
      <span className="truncate">{name}</span>
    </Tag>
  );
}

/** Discord roles next to a name, as items of a list. The last item counts those left out. */
export function RoleChips({ roles, max }: { roles: RoleBadge[]; max: number }) {
  const { format } = useServer();
  // One more fits in the place of "+1".
  const shown = roles.length === max + 1 ? roles : roles.slice(0, max);
  const rest = roles.slice(shown.length).map(({ name }) => name);
  return (
    <>
      {shown.map((role) => (
        <RoleChip key={role.id} as="li" name={role.name} color={role.color} look={role.look} />
      ))}
      {rest.length > 0 && (
        <li title={format.list(rest)} className="py-0.5 text-caption text-text-subtle">
          +{rest.length}
          <span className="sr-only">: {format.list(rest)}</span>
        </li>
      )}
    </>
  );
}
