import { type ReactNode, useEffect, useRef } from 'react';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import { cn } from '@/lib/cn';
import { useServer } from '@/shell/ServerContext';

export const PageHead = ({ title, lead, aside }: { title: string; lead?: string; aside?: ReactNode }) => (
  <header className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
    <div className="min-w-0 flex-1 basis-72">
      <h1 className="text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{title}</h1>
      {lead && <p className="mt-1 max-w-prose text-text-muted">{lead}</p>}
    </div>
    {aside}
  </header>
);

export interface TabItem {
  /** The end of the address; the first tab has none. */
  key?: string;
  label: string;
  count?: number;
}

/** Views of one page, each with an address of its own. */
export function Tabs({
  label,
  page,
  open,
  items,
  search = '',
}: {
  label: string;
  page: string;
  open: string | undefined;
  items: TabItem[];
  /** Kept in the address of every tab, like ?team=1. */
  search?: string;
}) {
  const { server, format } = useServer();
  const nav = useRef<HTMLElement>(null);
  // On a phone the open tab may stand outside the screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: looks for the open tab again when another one opens.
  useEffect(() => {
    const tab = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (nav.current && tab) nav.current.scrollLeft = tab.offsetLeft - (nav.current.clientWidth - tab.offsetWidth) / 2;
  }, [open]);
  return (
    <nav
      ref={nav}
      aria-label={label}
      className="no-scrollbar relative mb-5 flex overflow-x-auto border-b border-border max-md:-mx-4 max-md:px-2"
    >
      {items.map((item) => (
        <AppLink
          key={item.label}
          href={`/app/servers/${server.id}/${page}${item.key ? `/${item.key}` : ''}${search}`}
          aria-current={open === item.key ? 'page' : undefined}
          className={cn(
            'flex min-h-10 shrink-0 items-center gap-2 border-b-2 border-transparent px-3.5 font-medium whitespace-nowrap text-text-muted transition-colors duration-120 hover:text-text max-md:min-h-11 max-md:px-3',
            open === item.key && 'border-brand text-text',
          )}
        >
          {item.label}
          {item.count !== undefined && <span className="text-small text-text-subtle">{format.number(item.count)}</span>}
        </AppLink>
      ))}
    </nav>
  );
}

/** A row that opens to say more. */
export const Fold = ({
  title,
  hint,
  aside,
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <details className="group rounded-card border border-border bg-surface open:border-border-strong">
    <summary className="icon-host flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-card px-4 py-2.5 transition-colors duration-120 hover:bg-hover">
      <span className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere">{title}</span>
        {hint && <span className="block text-small text-text-subtle">{hint}</span>}
      </span>
      {aside}
      <Icon
        name="chevron"
        className="shrink-0 text-text-subtle group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-180"
      />
    </summary>
    <div className="page-in space-y-3 border-t border-border px-4 py-3">{children}</div>
  </details>
);

export type Fact = [label: string, value: ReactNode];

/** Labels with their values; those without a value are left out. */
export const Facts = ({ facts }: { facts: Fact[] }) => (
  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
    {facts
      .filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== false)
      .map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-small text-text-subtle">{label}</dt>
          <dd className="wrap-anywhere">{value}</dd>
        </div>
      ))}
  </dl>
);

export const Note = ({ tone = 'plain', children }: { tone?: 'plain' | 'warn'; children: ReactNode }) => (
  <p
    className={cn(
      'rounded-card border p-3 text-small',
      tone === 'warn' ? 'border-transparent bg-warn-tint text-warn' : 'border-border bg-surface text-text-muted',
    )}
  >
    {children}
  </p>
);
