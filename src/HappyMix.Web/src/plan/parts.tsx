import { type DataTag, type QueryKey, type UseQueryResult, useMutation, useQueryClient } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';
import { toast } from 'sonner';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card, Skeleton, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { addDays, noon } from '@/lib/format';
import { renew } from '@/lib/renew';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { NavLink } from '@/shell/NavLink';
import { areas } from '@/shell/nav';
import { useServer } from '@/shell/ServerContext';
import { useCounts } from '@/shell/useCounts';

/** The three pages of Plan: the title, one button and the tabs. */
export function PlanFrame({ action, children }: { action?: ReactNode; children: ReactNode }) {
  const t = useText();
  const { server } = useServer();
  const counts = useCounts();
  const pages = areas(server.id).find((area) => area.key === 'plan')?.pages ?? [];
  return (
    <>
      <header className="mb-4 flex min-h-11 items-center gap-4">
        <h1 className="flex-1 text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{t('Area_Plan')}</h1>
        {action}
      </header>
      <nav aria-label={t('Area_Plan')} className="mb-6 flex border-b border-border">
        {pages.map((page) => {
          const count = counts.ofPage(page);
          return (
            <NavLink
              key={page.href}
              href={page.href}
              className="-mb-px flex min-h-10 items-center justify-center gap-2 border-b-2 border-transparent px-3.5 font-medium text-text-muted transition-colors duration-120 hover:text-text max-md:min-h-11 max-md:flex-1 max-md:px-1.5"
              activeClassName="border-brand text-text"
            >
              {t(page.label)}
              {count > 0 && (
                <span className="text-small font-semibold text-warn">
                  <span aria-hidden="true">{count}</span>
                  <span className="sr-only">, {t.count('WaitingCount', count)}</span>
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>
      {children}
    </>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <AppLink
      href={href}
      className="icon-host -ml-2 inline-flex min-h-9.5 items-center gap-2 rounded-control px-2 text-small font-medium text-text-muted hover:bg-hover hover:text-text max-md:min-h-11"
    >
      <Icon name="previous" />
      {children}
    </AppLink>
  );
}

/** One of a few views or values, side by side. */
export function Segments<Value extends string>({
  label,
  value,
  options,
  onChange,
  fill,
  className,
}: {
  label: string;
  value: Value | undefined;
  options: readonly { value: Value; label: ReactNode }[];
  onChange: (value: Value) => void;
  fill?: boolean;
  className?: string;
}) {
  return (
    <fieldset
      aria-label={label}
      className={cn(
        'no-scrollbar inline-flex min-w-0 max-w-full overflow-x-auto rounded-control border border-border bg-surface-2 p-0.5',
        fill && 'flex w-full',
        className,
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'flex min-h-8 items-center justify-center gap-2 rounded-[3px] px-3 text-small font-medium whitespace-nowrap text-text-muted transition-colors duration-120 hover:text-text max-md:min-h-10',
            'aria-pressed:bg-sunken aria-pressed:text-text aria-pressed:ring-1 aria-pressed:ring-border-strong',
            fill && 'flex-1 px-1.5',
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

/** Seven dates to choose from, with something under each. */
export function DayStrip({
  from,
  value,
  onChange,
  children,
}: {
  from: string;
  value: string | undefined;
  onChange: (date: string) => void;
  children?: (date: string) => ReactNode;
}) {
  const t = useText();
  const { format } = useServer();
  return (
    <fieldset
      aria-label={t('Plan_Days')}
      className="no-scrollbar -mx-4 mb-5 flex min-w-0 snap-x gap-2 overflow-x-auto px-4 py-0.5 md:mx-0 md:grid md:grid-cols-7 md:overflow-visible md:px-0"
    >
      {Array.from({ length: 7 }, (_, index) => addDays(from, index)).map((date, index) => (
        <button
          key={date}
          type="button"
          aria-pressed={value === date}
          aria-label={format.fullDay(noon(date))}
          onClick={() => onChange(date)}
          className={cn(
            'flex min-w-0 snap-start flex-col gap-1 rounded-card border border-border bg-surface px-3 py-2.5 text-left transition-colors duration-120 hover:border-border-hover max-md:min-w-26 max-md:shrink-0',
            'aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset',
            children && 'min-h-22',
          )}
        >
          <span className="text-small text-text-subtle">{index ? format.weekday(date, 'short') : t('Today')}</span>
          <span className="text-heading font-semibold">{Number(date.slice(8))}</span>
          {children?.(date)}
        </button>
      ))}
    </fieldset>
  );
}

/** A big button that is chosen or not: a group, a person, a kind of vote. */
export const Choice = ({ className, ...props }: ComponentProps<'button'>) => (
  <button
    type="button"
    className={cn(
      'icon-host flex min-h-12 w-full items-center gap-3 rounded-card border border-border bg-surface px-3.5 py-2.5 text-left transition-colors duration-120 hover:border-border-hover',
      'aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset',
      className,
    )}
    {...props}
  />
);

export function Avatars({ ids, max = 5 }: { ids: string[]; max?: number }) {
  const { person, format } = useServer();
  if (ids.length === 0) return null;
  return (
    <span className="flex shrink-0 items-center" title={format.list(ids.map((id) => person(id).name))}>
      {ids.slice(0, max).map((id, index) => {
        const { name, avatarUrl } = person(id);
        return (
          <Avatar
            key={id}
            id={id}
            name={name}
            url={avatarUrl}
            className={cn('size-7 ring-2 ring-surface', index > 0 && '-ml-2')}
          />
        );
      })}
      {ids.length > max && <span className="ml-1.5 text-caption text-text-subtle">+{ids.length - max}</span>}
    </span>
  );
}

export const inputClass =
  'min-h-10 w-full min-w-0 rounded-control border border-border-strong bg-sunken px-3 text-body text-text placeholder:text-text-subtle max-md:min-h-11';

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the child.
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-small font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-caption text-text-subtle">{hint}</span>}
    </label>
  );
}

export function Check({ label, hint, ...props }: ComponentProps<'input'> & { label: string; hint?: string }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-start gap-3 py-1.5">
      <input type="checkbox" className="mt-0.5 size-4.5 shrink-0 accent-brand" {...props} />
      <span>
        {label}
        {hint && <span className="block text-caption text-text-subtle">{hint}</span>}
      </span>
    </label>
  );
}

export function More({ label, children }: { label?: string; children: ReactNode }) {
  const t = useText();
  return (
    <details className="group">
      <summary className="inline-flex min-h-9.5 cursor-pointer list-none items-center gap-2 font-medium text-small max-md:min-h-11">
        {label ?? t('Plan_MoreOptions')}
        <Icon
          name="chevron"
          className="size-4 opacity-60 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-180"
        />
      </summary>
      <div className="space-y-3 pt-2">{children}</div>
    </details>
  );
}

export function Empty({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <Card className="space-y-3 p-5">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {body && <p className="mt-1 max-w-prose text-text-muted">{body}</p>}
      </div>
      {children}
    </Card>
  );
}

/** What a query brought; a stand-in while it loads and a way to try again when it fails. */
export function Loaded<Data>({
  query,
  skeleton = 'h-56',
  children,
}: {
  query: UseQueryResult<Data>;
  skeleton?: string;
  children: (data: Data) => ReactNode;
}) {
  const t = useText();
  if (query.data !== undefined) return children(query.data);
  if (query.isError)
    return (
      <Card className="flex flex-wrap items-center gap-4 p-5">
        <p className="flex-1 text-text-muted">{query.error.message || t('Error_Block')}</p>
        <Button onClick={() => void query.refetch()}>
          <Icon name="refresh" />
          {t('Error_Retry')}
        </Button>
      </Card>
    );
  return (
    <div role="status" aria-label={t('Loading')}>
      <div className="relative">
        <Skeleton className={skeleton} />
        <Spinner className="late absolute inset-0 m-auto size-8 text-text-subtle" />
      </div>
    </div>
  );
}

/** Sends one change, shows the server's reason when it refuses, and refreshes what it touched. */
export function useChange<Input = void>({
  send,
  done,
  undo,
  after,
  refresh = [['plan'], ['home'], ['navigation']],
  show,
  inOrder = Boolean(show),
}: {
  send: (input: Input) => Promise<unknown>;
  done?: TextKey | ((input: Input) => string);
  undo?: (input: Input) => (() => Promise<unknown>) | undefined;
  after?: (input: Input) => void;
  refresh?: string[][];
  /** Changes what the page shows at once; it goes back when the server refuses. */
  show?: (
    input: Input,
    set: <Data>(options: { queryKey: DataTag<QueryKey, Data, Error> }, next: (data: Data) => Data) => void,
  ) => void;
  /** Changes of the same data are sent one after another, so the last one made is the one that stays. */
  inOrder?: boolean;
}) {
  const t = useText();
  const cache = useQueryClient();
  const { queries } = useServer();
  const renewAll = () => Promise.all(refresh.map((part) => renew(cache, [...queries.key, ...part])));
  const failed = (error: Error) => void toast.error(error.message || t('Error_Save'));
  const line = [...queries.key, 'change', refresh];
  return useMutation({
    mutationFn: send,
    ...(inOrder && { mutationKey: line, scope: { id: JSON.stringify(line) } }),
    onMutate: async (input) => {
      const before: [QueryKey, unknown][] = [];
      if (show) {
        await Promise.all(refresh.map((part) => cache.cancelQueries({ queryKey: [...queries.key, ...part] })));
        show(input, ({ queryKey }, next) => {
          before.push([queryKey, cache.getQueryData(queryKey)]);
          cache.setQueryData(queryKey, (data) => (data === undefined ? data : (next(data as never) as never)));
        });
      }
      return before;
    },
    onError: (error, _, before) => {
      for (const [key, data] of before ?? []) cache.setQueryData(key, data);
      failed(error);
    },
    onSuccess: (_, input) => {
      const back = undo?.(input);
      if (done)
        toast.success(typeof done === 'function' ? done(input) : t(done), {
          action: back && {
            label: t('Undo'),
            onClick: () => void back().catch(failed).finally(renewAll),
          },
        });
      after?.(input);
    },
    // A change still waiting refreshes the page itself; doing it now would show the old choice for a moment.
    onSettled: () => {
      if (!inOrder || cache.isMutating({ mutationKey: line }) <= 1) void renewAll();
    },
  });
}
