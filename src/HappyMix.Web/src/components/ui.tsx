import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { AppLink } from './AppLink';

type Variant = 'primary' | 'secondary' | 'quiet';

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-brand-ink hover:bg-brand-hover border-transparent',
  secondary: 'border-border-strong bg-surface-2 text-text hover:border-border-hover hover:bg-hover',
  quiet: 'border-transparent text-text-muted hover:bg-hover hover:text-text',
};

export const buttonClass = (variant: Variant = 'secondary', className?: string) =>
  cn(
    'icon-host inline-flex min-h-9.5 items-center justify-center gap-2 rounded-control border px-4 text-small font-medium',
    'transition-colors duration-120 disabled:pointer-events-none disabled:opacity-45 max-md:min-h-11',
    variants[variant],
    className,
  );

/** A turning ring: something is on its way. The text or label around it says what. */
export const Spinner = ({ className }: { className?: string }) => (
  <span aria-hidden="true" className={cn('spinner inline-block size-5 shrink-0', className)} />
);

/**
 * With `busy` it can't be pressed. The button that was pressed shows a ring in place of its text, so in a row of
 * buttons that wait for the same answer only that one does.
 */
export function Button({
  variant,
  className,
  busy = false,
  disabled,
  onClick,
  children,
  ...props
}: ComponentProps<'button'> & { variant?: Variant; busy?: boolean }) {
  const pressed = useRef(0);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!busy) return;
    setWaiting(Date.now() - pressed.current < 1000);
    return () => setWaiting(false);
  }, [busy]);
  return (
    <button
      type="button"
      className={cn(buttonClass(variant, className), waiting && 'is-waiting')}
      disabled={disabled || busy}
      aria-busy={waiting || undefined}
      onClick={(event) => {
        pressed.current = Date.now();
        onClick?.(event);
      }}
      {...props}
    >
      {children}
      {waiting && <Spinner className={variant === 'primary' ? 'text-brand-ink' : 'text-text'} />}
    </button>
  );
}

export const LinkButton = ({ variant, className, ...props }: ComponentProps<'a'> & { variant?: Variant }) => (
  <AppLink className={buttonClass(variant, className)} {...props} />
);

export const IconButton = ({ className, label, ...props }: ComponentProps<'button'> & { label: string }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    className={cn(
      'icon-host relative inline-flex size-9.5 shrink-0 items-center justify-center rounded-control border border-border-strong text-text',
      'transition-colors duration-120 hover:border-border-hover hover:bg-hover disabled:pointer-events-none disabled:opacity-40 max-md:size-11',
      className,
    )}
    {...props}
  />
);

const tones = {
  plain: 'bg-surface-2 text-text-muted',
  warn: 'bg-warn-tint text-warn',
  info: 'bg-inherit-tint text-inherit',
  good: 'bg-mint-tint text-mint',
  live: 'bg-danger-tint text-danger',
};
export type Tone = keyof typeof tones;

export const Badge = ({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) => (
  <span
    className={cn(
      'inline-block shrink-0 rounded-control px-2 py-0.5 text-caption font-medium whitespace-nowrap',
      tones[tone],
    )}
  >
    {children}
  </span>
);

export const Card = ({ className, ...props }: ComponentProps<'div'>) => (
  <div className={cn('rounded-card border border-border bg-surface', className)} {...props} />
);

export const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn('loading-block rounded-card', className)} />
);

/** A thin bar from 0 to 1. */
export function Bar({
  value,
  from = 0,
  tone = 'plain',
}: {
  value: number;
  from?: number;
  tone?: 'plain' | 'good' | 'info';
}) {
  const color = { plain: 'bg-border-strong', good: 'bg-mint-fill', info: 'bg-c-sky' }[tone];
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
      <div
        className={cn('bar-in h-full rounded-full', color)}
        style={{ marginLeft: `${from * 100}%`, width: `${value * 100}%` }}
      />
    </div>
  );
}
