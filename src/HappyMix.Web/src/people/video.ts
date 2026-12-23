import type { Part } from '@/settings/cut';
import { movingWebp } from './webp';

/** The longest part of a video that can be kept, in seconds. */
export const longest = 10;

export const isVideo = (file: Blob) => file.type.startsWith('video/');

const event = (video: HTMLVideoElement, name: string, start: () => void) =>
  new Promise<void>((done, fail) => {
    const waited = setTimeout(() => finish(() => fail(new Error(`No ${name}`))), 15_000);
    const finish = (then: () => void) => {
      clearTimeout(waited);
      video.removeEventListener(name, happened);
      video.removeEventListener('error', broken);
      then();
    };
    const happened = () => finish(done);
    const broken = () => finish(() => fail(new Error('Not a video')));
    video.addEventListener(name, happened);
    video.addEventListener('error', broken);
    start();
  });

const seek = (video: HTMLVideoElement, time: number) =>
  event(video, 'seeked', () => {
    video.currentTime = time;
  });

/** A video that isn't on the page, ready to be read. */
export async function openVideo(src: string) {
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  await event(video, 'loadeddata', () => {
    video.src = src;
    video.load();
  });
  // Recordings often don't say how long they are until their end was looked at.
  if (!Number.isFinite(video.duration)) await seek(video, 1e7);
  if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Not a video');
  return video;
}

/** Whether this browser can write WebP; Safari can't and gives a PNG. */
const writesWebp = async () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  return (await still(canvas)).type === 'image/webp';
};

const still = async (canvas: HTMLCanvasElement) => {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.75));
  if (!blob) throw new Error('No picture');
  return blob;
};

interface Making {
  draw: (canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) => Promise<number>;
  finish: (width: number, height: number) => Blob;
}

function asWebp(delay: number): Making {
  const files: Uint8Array[] = [];
  let size = 0;
  return {
    draw: async (canvas) => {
      files.push(new Uint8Array(await (await still(canvas)).arrayBuffer()));
      size += files.at(-1)?.length ?? 0;
      return size;
    },
    finish: (width, height) => new Blob([movingWebp(files, width, height, delay)], { type: 'image/webp' }),
  };
}

async function asGif(delay: number): Promise<Making> {
  const { applyPalette, GIFEncoder, quantize } = await import('gifenc');
  const gif = GIFEncoder();
  return {
    draw: async ({ width, height }, context) => {
      const { data } = context.getImageData(0, 0, width, height);
      const palette = quantize(data, 256);
      gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay, repeat: 0 });
      return gif.bytes().length;
    },
    finish: () => {
      gif.finish();
      return new Blob([gif.bytes()], { type: 'image/gif' });
    },
  };
}

/**
 * Turns a part of a video into a picture that moves, without sound. It happens here in the browser, so the video itself is never
 * sent. When the result would be over the limit it is made again, smaller. Null when it doesn't fit at all.
 */
export async function movingPicture(
  video: HTMLVideoElement,
  { start, end }: Part,
  most: number,
  signal: AbortSignal,
  onProgress: (done: number) => void,
): Promise<Blob | null> {
  const webp = await writesWebp();
  const delay = webp ? 80 : 100;
  const count = Math.max(2, Math.round(((end - start) * 1000) / delay));
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: !webp });
  if (!context) throw new Error('No canvas');
  const longer = Math.max(video.videoWidth, video.videoHeight);

  /** The pictures with these numbers, until they are over the limit; how large they are together, and the result when all fit. */
  const draw = async (side: number, numbers: number[], onDrawn?: (made: number) => void) => {
    canvas.width = Math.max(1, Math.round((video.videoWidth * side) / longer));
    canvas.height = Math.max(1, Math.round((video.videoHeight * side) / longer));
    const making = webp ? asWebp(delay) : await asGif(delay);
    let size = 0;
    let made = 0;
    for (const number of numbers) {
      signal.throwIfAborted();
      await seek(video, Math.min(start + (number * delay) / 1000, Math.max(0, video.duration - 0.01)));
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      size = await making.draw(canvas, context);
      made++;
      onDrawn?.(made);
      if (size > most) return { each: size / made };
    }
    const picture = making.finish(canvas.width, canvas.height);
    return { each: size / made, picture: picture.size <= most ? picture : undefined };
  };

  let side = Math.min(webp ? 800 : 480, longer);
  // A few pictures tell how large all of them will be, so they are rarely made twice.
  const some = Array.from({ length: Math.min(4, count) }, (_, at) =>
    Math.floor(((at + 0.5) * count) / Math.min(4, count)),
  );
  const smaller = (each: number) => Math.floor(side * Math.min(1, 0.85 * Math.sqrt(most / (each * count))));
  const first = await draw(side, some);
  if (first.each * count > most * 0.9) side = smaller(first.each);
  const all = Array.from({ length: count }, (_, at) => at);
  while (side >= 160) {
    const { each, picture } = await draw(side, all, (made) => onProgress(made / count));
    if (picture) return picture;
    side = Math.min(smaller(each), Math.floor(side * 0.85));
  }
  return null;
}

/** Small pictures from all over the video, side by side. */
export async function drawStrip(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  const count = 8;
  const wide = canvas.width / count;
  const scale = Math.max(wide / video.videoWidth, canvas.height / video.videoHeight);
  const [width, height] = [wide / scale, canvas.height / scale];
  for (let at = 0; at < count; at++) {
    await seek(video, ((at + 0.5) / count) * video.duration);
    const [x, y] = [(video.videoWidth - width) / 2, (video.videoHeight - height) / 2];
    context?.drawImage(video, x, y, width, height, at * wide, 0, wide, canvas.height);
  }
}
