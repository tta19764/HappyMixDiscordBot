import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { depths, effects, rays, type Thing, type Tint } from './effects';
import { pictureUrl, type Vars, whileSeen } from './pictures';
import { useWorn } from './worn';

/** Its own picture, or only its shape in a color of the theme. */
const drawn = (picture: string, tint?: Tint): Vars =>
  tint
    ? { maskImage: pictureUrl(picture), backgroundColor: `var(--look-${tint})` }
    : { backgroundImage: pictureUrl(picture) };

/** Moves it by half its size, so that its middle is where its corner was. */
const middle = ({ size, tall = 1, middle }: Thing) =>
  middle && { marginLeft: middle[0] - size / 2, marginTop: middle[1] - (size * tall) / 2 };

function One({ thing }: { thing: Thing }) {
  const { picture, tint, left, top, size, tall = 1, shown, way, seconds, late, own, ownSeconds = 0, strip } = thing;
  // What crosses goes through a row as wide as the card, the rest through a column as tall as it.
  const across = way === 'cross';
  const mirror = thing.back && '-scale-x-100';
  const image = drawn(picture, tint);
  const inside = strip ? (
    <i className={cn('look-window', mirror)}>
      <i
        className="look-strip look-move"
        style={{ ...image, '--count': strip.count, animationDuration: `${strip.seconds}s` } as Vars}
      />
    </i>
  ) : (
    <i className={cn('look-picture', mirror)} style={image} />
  );
  return (
    <i
      className={`look-way look-way-${way} look-move`}
      style={
        {
          left: across ? 0 : `${left}%`,
          width: across ? '100%' : size,
          '--from': `${left}%`,
          '--wide': `${size}px`,
          opacity: shown,
          '--at': `${top}%`,
          '--size': `${size * tall}px`,
          '--drift': `${thing.drift ?? 0}px`,
          '--turn': `${thing.turn ?? 0}deg`,
          animationDuration: `${seconds}s`,
          animationDelay: `${-late}s`,
          animationDirection: thing.back ? 'reverse' : undefined,
        } as Vars
      }
    >
      <i
        className={own ? `look-own look-own-${own} look-move` : 'look-own'}
        style={{
          width: size,
          height: size * tall,
          animationDuration: `${ownSeconds}s`,
          animationDelay: `${-late}s`,
          ...middle(thing),
        }}
      >
        {inside}
      </i>
    </i>
  );
}

export function Effect({ look }: { look: string }) {
  const scene = effects[look];
  if (!scene) return null;
  return (
    <span ref={whileSeen} aria-hidden="true" className={cn('look-effect', `look-${look}`)}>
      {scene.ground && (
        <i
          className="look-ground"
          style={{
            backgroundImage: pictureUrl(scene.ground.picture),
            backgroundPosition: `${scene.ground.left}% ${scene.ground.top}%`,
          }}
        />
      )}
      {scene.bands?.map(({ picture, tint, height, above = 0, shown, seconds, back }) => (
        <i
          key={picture + height}
          className={cn('look-band look-move', !tint && 'look-band-own')}
          style={{
            ...drawn(picture, tint),
            height: `${height}%`,
            bottom: `${above}%`,
            opacity: shown,
            animationDuration: `${seconds}s`,
            animationDirection: back ? 'reverse' : undefined,
          }}
        />
      ))}
      <span className={cn('look-things', scene.ground && 'look-things-all')}>
        {scene.things.map((thing) => (
          <One key={thing.id} thing={thing} />
        ))}
      </span>
      {scene.floor && (
        <>
          <i className="look-sun" style={drawn('sun')} />
          <i className="look-floor">
            <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
              {rays.map((x) => (
                <line key={x} x1="50" y1="0" x2={x} y2="100" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
            {depths.slice(1).map((next, index) => (
              <i
                key={next}
                className="look-move"
                style={{ '--at': `${depths[index]}%`, '--next': `${next}%` } as Vars}
              />
            ))}
          </i>
        </>
      )}
    </span>
  );
}

/** The effect someone wears, behind the content of a card that is `relative isolate`. It is drawn only while on the screen. */
export function CardEffect({ id, className }: { id: string; className?: string }) {
  const effect = useWorn(id)?.effect;
  const place = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!effect || !place.current) return;
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting ?? false));
    watcher.observe(place.current);
    return () => watcher.disconnect();
  }, [effect]);
  if (!effect) return null;
  return (
    <span
      ref={place}
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 -z-1 rounded-[inherit]', className)}
    >
      {seen && <Effect look={effect} />}
    </span>
  );
}

/** A mini profile or the top of a profile, with the effect someone wears behind it. */
export function Dressed({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const effect = useWorn(id)?.effect;
  return (
    <div className={cn('relative isolate', className)}>
      {effect && <Effect look={effect} />}
      {children}
    </div>
  );
}
