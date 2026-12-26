import type { ReactNode } from 'react';
import { frames, type Layer, room } from './frames';
import { pictureUrl, type Vars, whileSeen } from './pictures';

const box = ({ spot }: Layer): Vars | undefined => {
  if (!spot) return undefined;
  const turn = (spot.turn * Math.PI) / 180;
  const at = (middle: number) => `${((room / 2 + middle - spot.size / 2) / room) * 100}%`;
  const size = `${(spot.size / room) * 100}%`;
  return { left: at(Math.sin(turn) * spot.away), top: at(-Math.cos(turn) * spot.away), width: size, height: size };
};

function Picture({ layer }: { layer: Layer }) {
  const { picture, moves = [], strip, flip } = layer;
  const image: Vars = { backgroundImage: pictureUrl(picture) };
  let shown: ReactNode = strip ? (
    <i className="look-window">
      <i
        className="look-strip look-move"
        style={{ ...image, '--count': strip.count, animationDuration: `${strip.seconds}s` } as Vars}
      />
    </i>
  ) : (
    <i className={flip ? 'look-picture -scale-x-100' : 'look-picture'} style={image} />
  );
  for (const { how, seconds, late = 0, back } of moves.toReversed())
    shown = (
      <i
        className={`look-turn look-turn-${how} look-move`}
        style={{
          animationDuration: `${seconds}s`,
          animationDelay: `${-late}s`,
          animationDirection: back ? (how === 'spin' ? 'reverse' : 'alternate-reverse') : undefined,
        }}
      >
        {shown}
      </i>
    );
  return (
    <i className={`look-layer look-on-${picture}`} style={box(layer)}>
      {shown}
    </i>
  );
}

/** A border around a round picture. It lies over the element it is in, a little bigger. */
export const Frame = ({ look }: { look: string }) => (
  <span ref={whileSeen} aria-hidden="true" className="look-frame">
    {frames[look]?.map((layer, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: the layers of a frame never change places.
      <Picture key={index} layer={layer} />
    ))}
  </span>
);
