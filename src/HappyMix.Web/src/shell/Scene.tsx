import { useLocation } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Skeleton, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { type Move, moves, type Part, sceneOf, scenes, stage, takeStage } from './scenes';

const css = (move: Move, step: number) => {
  const at = (values: number[] | undefined, usual: number) => values?.[step] ?? values?.at(-1) ?? usual;
  return `translate(${at(move.x, 0)}px, ${at(move.y, 0)}px) rotate(${at(move.turn, 0)}deg) scale(${at(move.wide, 1)}, ${at(move.tall, 1)})`;
};

/** The steps of a move as the browser plays them. */
export function keyframes(move: Move): Keyframe[] {
  const count = Math.max(
    ...[move.x, move.y, move.turn, move.wide, move.tall, move.shown].map((all) => all?.length ?? 0),
  );
  return Array.from({ length: count }, (_, step) => ({
    transform: css(move, step),
    ...(move.shown && { opacity: move.shown[step] ?? move.shown.at(-1) }),
    easing: move.even ? 'linear' : 'ease-in-out',
  }));
}

/** The drawing that belongs to the open page. It plays on while the page loads, and a few times where it only decorates. */
export function Scene({ times = Number.POSITIVE_INFINITY, className }: { times?: number; className?: string }) {
  const { pathname } = useLocation();
  const name = sceneOf(pathname.replace(/^(\/app)?\/servers\/[^/]+/, ''));
  const picture = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const playing = [...(picture.current?.children ?? [])].flatMap((element, at) => {
      const part = (scenes[name] as Part[])[at];
      if (!part?.move || !element.animate) return [];
      const move: Move = moves[part.move];
      const duration = move.seconds * 1000;
      // Starting in the middle of it instead of waiting: everything moves from the first moment.
      return element.animate(keyframes(move), { duration, iterations: times, iterationStart: part.late ?? 0 });
    });
    return () => {
      for (const one of playing) one.cancel();
    };
  }, [name, times]);
  return (
    <svg
      ref={picture}
      viewBox={`0 0 ${stage.width} ${stage.height}`}
      aria-hidden="true"
      data-scene={name}
      className={cn('fill-none stroke-2 stroke-text-subtle', className)}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {(scenes[name] as Part[]).map((part) => (
        <path
          key={part.d + part.move}
          d={part.d}
          className={part.bright ? 'stroke-mint' : undefined}
          style={{ transformOrigin: (part.at ?? [stage.width / 2, stage.height / 2]).map((at) => `${at}px`).join(' ') }}
        />
      ))}
    </svg>
  );
}

/** Whether this is the part of the page that plays the scene while several load. */
function useStage() {
  const { pathname } = useLocation();
  const [mine, setMine] = useState(false);
  useEffect(() => {
    const leave = takeStage(pathname);
    setMine(leave !== undefined);
    return leave;
  }, [pathname]);
  return mine;
}

/** In the place of one part of a page. */
export function Coming({ skeleton }: { skeleton?: string }) {
  const t = useText();
  const mine = useStage();
  return (
    <div role="status" aria-label={t('Loading')}>
      <div className="relative">
        <Skeleton className={skeleton} />
        {mine ? (
          <Scene className="late absolute inset-0 m-auto h-3/5 max-h-32 min-h-10" />
        ) : (
          <Spinner className="late absolute inset-0 m-auto size-8 text-text-subtle" />
        )}
      </div>
    </div>
  );
}

/** In the place of a page whose file or server is still on its way. */
export function PageComing() {
  const t = useText();
  return (
    <div role="status" aria-label={t('Loading')} className="grid min-h-[60dvh] place-content-center">
      <Scene className="late w-48 max-w-full" />
    </div>
  );
}
