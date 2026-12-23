import type { RoleBadge } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useServer } from '@/shell/ServerContext';

/** The role's color in Discord. */
export const RoleDot = ({ color, className }: { color: string | null; className?: string }) => (
  <span
    aria-hidden="true"
    className={cn('size-2.5 shrink-0 rounded-full bg-text-subtle', className)}
    style={color ? { background: color } : undefined}
  />
);

/** Discord roles next to a name, as items of a list. The last item counts those left out. */
export function RoleChips({ roles, max }: { roles: RoleBadge[]; max: number }) {
  const { format } = useServer();
  // One more fits in the place of "+1".
  const shown = roles.length === max + 1 ? roles : roles.slice(0, max);
  const rest = roles.slice(shown.length).map(({ name }) => name);
  return (
    <>
      {shown.map((role) => (
        <li
          key={role.id}
          className="flex max-w-48 items-center gap-1.5 rounded-control border border-border px-1.5 py-px text-caption font-medium"
        >
          <RoleDot color={role.color} className="size-2" />
          <span className="truncate">{role.name}</span>
        </li>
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
