import { useReducedMotion } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Icon } from './Icon';
import { IconButton } from './ui';

const pauseBetweenMoves = 6000;

/**
 * A row of cards that people move: with the arrows, swiping, scrolling or the arrow keys. The next card peeks in. CSS
 * scroll snapping does the moving, so it works like any other scrolling. With `autoMove` it also goes one card further
 * every few seconds and starts over at the end, except while someone points at it or uses it with the keyboard, while it
 * is off screen, and with reduced motion.
 */
export function Slider({
  title,
  link,
  items,
  itemClass,
  autoMove = false,
}: {
  title: string;
  link?: ReactNode;
  items: { key: string; content: ReactNode }[];
  itemClass: string;
  autoMove?: boolean;
}) {
  const t = useText();
  const track = useRef<HTMLUListElement>(null);
  const [seen, setSeen] = useState({ first: 0, last: 0, atStart: true, atEnd: true });
  const count = items.length;

  const measure = useCallback(() => {
    const list = track.current;
    if (!list) return;
    const { left, right } = list.getBoundingClientRect();
    // Cards that are (almost) whole.
    const whole = [...list.children].flatMap((card, index) => {
      const box = card.getBoundingClientRect();
      return box.left >= left - 8 && box.right <= right + 8 ? [index] : [];
    });
    const first = whole[0] ?? 0;
    const next = {
      first,
      last: whole.at(-1) ?? first,
      atStart: list.scrollLeft < 8,
      atEnd: list.scrollLeft + list.clientWidth > list.scrollWidth - 8,
    };
    setSeen((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: measure again when the number of cards changes.
  useEffect(() => {
    measure();
    if (!track.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(track.current);
    return () => observer.disconnect();
  }, [measure, count]);

  const show = (index: number) => {
    const list = track.current;
    const card = list?.children[Math.max(0, Math.min(count - 1, index))] as HTMLElement | undefined;
    if (!list || !card) return;
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [origin] = list.children as unknown as HTMLElement[];
    list.scrollTo({ left: card.offsetLeft - (origin?.offsetLeft ?? 0), behavior: smooth ? 'smooth' : 'instant' });
  };
  const page = seen.last - seen.first + 1;
  const back = () => show(seen.first - page);
  const forward = () => show(seen.first + page);
  const moves = !(seen.atStart && seen.atEnd);

  const canAutoMove = !useReducedMotion() && autoMove && moves;
  const [stopped, setStopped] = useState(false);
  const [pointedAt, setPointedAt] = useState(false);
  const [focused, setFocused] = useState(false);
  const running = canAutoMove && !stopped && !pointedAt && !focused;
  const advance = useEffectEvent(() => {
    const list = track.current;
    if (!list || document.hidden) return;
    const { top, bottom } = list.getBoundingClientRect();
    const middle = (top + bottom) / 2;
    if (middle > 0 && middle < innerHeight) show(seen.atEnd ? 0 : seen.first + 1);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: a card someone has just moved to stays for the whole time.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(advance, pauseBetweenMoves);
    return () => clearInterval(timer);
  }, [running, seen.first]);

  return (
    <section
      aria-label={title}
      className="min-w-0"
      onPointerEnter={(event) => event.pointerType === 'mouse' && setPointedAt(true)}
      onPointerLeave={() => setPointedAt(false)}
      // Only the keyboard's focus: a clicked button keeps the focus after the mouse is gone.
      onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      <header className="mb-3 flex min-h-8.5 items-center gap-3">
        <h2 className="flex-1 text-heading font-semibold">{title}</h2>
        {link}
        {moves && (
          <>
            <span className="text-small text-text-subtle max-md:hidden" aria-live={running ? 'off' : 'polite'}>
              {t('Slider_Position', seen.first + 1, seen.last + 1, count)}
            </span>
            {canAutoMove && (
              <IconButton
                label={t(stopped ? 'Slider_Play' : 'Slider_Pause')}
                className="size-8.5"
                onClick={() => setStopped(!stopped)}
              >
                <Icon name={stopped ? 'play' : 'pause'} className="size-4.5" />
              </IconButton>
            )}
            <div className="flex gap-2 max-md:hidden">
              <IconButton label={t('Slider_Previous')} className="size-8.5" disabled={seen.atStart} onClick={back}>
                <Icon name="previous" />
              </IconButton>
              <IconButton label={t('Slider_Next')} className="size-8.5" disabled={seen.atEnd} onClick={forward}>
                <Icon name="next" />
              </IconButton>
            </div>
            <div className="-mr-1 flex md:hidden">
              {items.map((item, index) => (
                <button
                  key={item.key}
                  type="button"
                  aria-label={t('Slider_GoTo', index + 1)}
                  aria-current={index === seen.first}
                  onClick={() => show(index)}
                  className="grid h-6 place-items-center px-1"
                >
                  <span
                    className={cn(
                      'h-1.5 rounded-full transition-all duration-180',
                      index === seen.first ? 'w-4 bg-brand' : 'w-1.5 bg-border-strong',
                    )}
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </header>
      <ul
        ref={track}
        onScroll={measure}
        // A scrolling area has to be reachable with the keyboard.
        tabIndex={moves ? 0 : undefined}
        aria-label={title}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const move = { ArrowLeft: seen.first - 1, ArrowRight: seen.first + 1, Home: 0, End: count - 1 }[event.key];
          if (move === undefined) return;
          event.preventDefault();
          show(move);
        }}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto overscroll-x-contain px-4 md:mx-0 md:scroll-px-0 md:rounded-card md:px-0"
      >
        {items.map((item) => (
          <li key={item.key} className={cn('flex shrink-0 snap-start', itemClass)}>
            {item.content}
          </li>
        ))}
      </ul>
    </section>
  );
}
