import type { ComponentProps, ReactNode } from 'react';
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

export const Button = ({ variant, className, ...props }: ComponentProps<'button'> & { variant?: Variant }) => (
  <button type="button" className={buttonClass(variant, className)} {...props} />
);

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
  <div className={cn('rounded-card bg-surface motion-safe:animate-pulse', className)} />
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
