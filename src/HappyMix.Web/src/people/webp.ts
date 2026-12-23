/** Puts still WebP pictures together into one that moves. The format: developers.google.com/speed/webp/docs/riff_container */

const text = (value: string) => [...value].map((letter) => letter.charCodeAt(0));
const little = (value: number, bytes: number) => Array.from({ length: bytes }, (_, at) => (value >>> (8 * at)) & 255);

function chunk(name: string, ...parts: ArrayLike<number>[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  // A chunk with an odd length gets an empty byte that its size leaves out.
  const data = new Uint8Array(8 + size + (size % 2));
  data.set([...text(name), ...little(size, 4)]);
  let at = 8;
  for (const part of parts) {
    data.set(part, at);
    at += part.length;
  }
  return data;
}

/** The chunks of a still WebP that hold its picture, as they are. */
function picture(file: Uint8Array) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const found: Uint8Array[] = [];
  for (let at = 12; at + 8 <= file.length; ) {
    const name = String.fromCharCode(...file.subarray(at, at + 4));
    const size = view.getUint32(at + 4, true);
    const next = at + 8 + size + (size % 2);
    if (['ALPH', 'VP8 ', 'VP8L'].includes(name)) found.push(file.subarray(at, next));
    at = next;
  }
  if (found.length === 0) throw new Error('Not a WebP');
  return found;
}

/** Repeats without end. `delay` is how long each picture shows, in milliseconds. */
export function movingWebp(files: Uint8Array[], width: number, height: number, delay: number): Uint8Array<ArrayBuffer> {
  const size = [...little(width - 1, 3), ...little(height - 1, 3)];
  const replaces = 2;
  return chunk(
    'RIFF',
    text('WEBP'),
    chunk('VP8X', [2, 0, 0, 0], size),
    chunk('ANIM', [0, 0, 0, 0], [0, 0]),
    ...files.map((file) => chunk('ANMF', [0, 0, 0, 0, 0, 0], size, little(delay, 3), [replaces], ...picture(file))),
  );
}
