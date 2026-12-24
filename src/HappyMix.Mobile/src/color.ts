/** A share of the first color in the second, both like #a1b2c3. */
export function mix(first: string, second: string, share: number) {
  const part = (at: number) => {
    const [one, other] = [first, second].map((color) => Number.parseInt(color.slice(at, at + 2), 16)) as [
      number,
      number,
    ];
    return Math.round(one * share + other * (1 - share))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(1)}${part(3)}${part(5)}`;
}

/** The color at a place from 0 to 1 between colors that blend into each other. */
export function along(colors: readonly string[], at: number) {
  const place = Math.min(1, Math.max(0, at)) * (colors.length - 1);
  const from = Math.min(colors.length - 2, Math.floor(place));
  return mix(colors[from + 1] as string, colors[from] as string, place - from);
}

/** The color with a part of it to see through. */
export const clear = (color: string, share: number) =>
  `${color}${Math.round(share * 255)
    .toString(16)
    .padStart(2, '0')}`;
