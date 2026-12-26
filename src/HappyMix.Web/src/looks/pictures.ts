import type { CSSProperties } from 'react';

// Never put into the code itself: each is loaded when someone wears it.
const files = import.meta.glob<string>('./pictures/*.webp', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

/** Where a picture of a look is; frames.ts and effects.ts name them. */
export function pictureUrl(name: string) {
  const file = files[`./pictures/${name}.webp`];
  return file ? `url("${file}")` : 'none';
}

/** Marks what is out of the screen, so that looks.css stops it there. For a `ref`. */
export function whileSeen(element: HTMLElement | null) {
  if (!element) return;
  watcher ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) target.toggleAttribute('data-away', !isIntersecting);
  });
  watcher.observe(element);
  return () => watcher?.unobserve(element);
}
let watcher: IntersectionObserver | undefined;

export type Vars = CSSProperties & Record<`--${string}`, string | number>;
