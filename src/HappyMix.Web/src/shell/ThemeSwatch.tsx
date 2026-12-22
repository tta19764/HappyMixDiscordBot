import type { Scheme } from '@/lib/theme';

const house = { dark: 'night', light: 'sand' } as const;

/** A tiny page in the scheme's own colours: the data attributes switch the colours inside it (see themes.css). */
export function ThemeSwatch({ scheme }: { scheme: Scheme }) {
  return (
    <span
      aria-hidden="true"
      data-theme={scheme.base}
      data-scheme={scheme.name ? scheme.value : house[scheme.base]}
      className="flex h-6 w-9 shrink-0 overflow-hidden rounded-control border border-border-strong bg-bg"
    >
      <span className="w-2 bg-side" />
      <span className="flex flex-1 items-center justify-center gap-0.5">
        <span className="size-1.5 rounded-full bg-brand" />
        <span className="size-1.5 rounded-full bg-c-mint" />
        <span className="size-1.5 rounded-full bg-c-pink" />
      </span>
    </span>
  );
}
