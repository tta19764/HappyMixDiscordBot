import { bars, flames, leaf, leaves, pixels, size, star } from './shapes';

const middle = size / 2;
const box = `0 0 ${size} ${size}`;

function Drawing({ look }: { look: string }) {
  switch (look) {
    case 'frame-gold':
      return <i className="look-ring look-gold" />;
    case 'frame-champion':
      return (
        <>
          <i className="look-ring look-gold look-spin look-move" />
          <svg aria-hidden="true" viewBox={box}>
            {[-56, -28, 0, 28, 56].map((turn, index) => (
              <path
                key={turn}
                d={star}
                className="look-star look-move"
                style={{ animationDelay: `${index * -0.4}s` }}
                transform={`rotate(${turn} ${middle} ${middle}) translate(${middle} ${middle + 55}) scale(${turn === 0 ? 1.9 : 1.4})`}
              />
            ))}
          </svg>
        </>
      );
    case 'frame-sound':
      return (
        <svg aria-hidden="true" viewBox={box} className="look-sound" strokeWidth="2.8" strokeLinecap="round">
          {bars.map((path, group) => (
            <path key={path} d={path} className="look-move" style={{ animationDelay: `${group * -0.3}s` }} />
          ))}
        </svg>
      );
    case 'frame-spectrum':
      return <i className="look-ring look-spectrum look-move" />;
    case 'frame-glow':
      return (
        <>
          <i className="look-halo look-move" />
          <i className="look-ring look-glow" />
        </>
      );
    case 'frame-laurel':
      return (
        <svg aria-hidden="true" viewBox={box}>
          {[1, -1].map((side) => (
            <g key={side} transform={`translate(${middle} ${middle}) scale(${side} 1)`}>
              {leaves.map(({ turn, inwards }) => (
                <path
                  key={turn}
                  d={leaf}
                  className={inwards ? 'look-leaf-dark' : 'look-leaf'}
                  transform={`rotate(${turn}) translate(0 54) rotate(${inwards ? 196 : 158})`}
                />
              ))}
            </g>
          ))}
          <circle cx={middle} cy={middle + 55} r="3.5" className="look-berry" />
        </svg>
      );
    case 'frame-pixel':
      return (
        <svg aria-hidden="true" viewBox={box} shapeRendering="crispEdges">
          <path d={pixels[0]} fill="var(--hm-c-violet)" />
          <path d={pixels[1]} fill="var(--hm-c-sky)" />
        </svg>
      );
    case 'frame-stitch':
      return (
        <svg aria-hidden="true" viewBox={box} fill="none">
          <circle cx={middle} cy={middle} r="54.5" strokeWidth="10" className="look-cloth" />
          <circle
            cx={middle}
            cy={middle}
            r="54.5"
            strokeWidth="2.6"
            pathLength="96"
            strokeDasharray="2.4 1.6"
            strokeLinecap="round"
            className="look-thread"
          />
        </svg>
      );
    case 'frame-fire':
      return (
        <svg aria-hidden="true" viewBox={box} shapeRendering="crispEdges">
          {flames.map(([inner, body, tip], moment) => (
            <g key={inner} className={`look-flame look-move look-flame-${moment}`}>
              <path d={tip} fill="#d9361e" />
              <path d={body} fill="#f5822a" />
              <path d={inner} fill="#ffd257" />
            </g>
          ))}
        </svg>
      );
    case 'frame-orbit':
      return (
        <svg aria-hidden="true" viewBox={box} fill="none">
          <circle cx={middle} cy={middle} r="55" strokeWidth="1.5" stroke="var(--hm-border-strong)" />
          <g className="look-orbit look-move">
            {['sky', 'pink'].map((color, index) => (
              <g key={color} transform={`rotate(${index * 180} ${middle} ${middle})`} color={`var(--hm-c-${color})`}>
                <path
                  d={`M${middle - 38.9} ${middle - 38.9}A55 55 0 0 1 ${middle} 7`}
                  stroke="currentColor"
                  strokeWidth="3"
                  opacity=".45"
                />
                <circle cx={middle} cy="7" r="5" fill="currentColor" />
              </g>
            ))}
          </g>
        </svg>
      );
    default:
      return null;
  }
}

/** A border around a round picture. It lies over the element it is in, a little bigger. */
export const Frame = ({ look }: { look: string }) => (
  <span aria-hidden="true" className="look-frame">
    <Drawing look={look} />
  </span>
);
