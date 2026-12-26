import type { Size } from '@/components/crop';
import { busiest } from './layout';

/** What the tool has to know about a picture: its size and where its main part is. */
export interface Looked extends Size {
  point: { x: number; y: number };
}

/** Opens a picture and looks at its first frame. */
export async function lookAt(src: string): Promise<Looked> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const size = { width: image.naturalWidth, height: image.naturalHeight };
  // Small enough to be done at once, and still a face.
  const scale = 72 / Math.max(size.width, size.height);
  const [width, height] = [size.width, size.height].map((side) => Math.max(2, Math.round(side * scale))) as [
    number,
    number,
  ];
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context?.drawImage(image, 0, 0, width, height);
  try {
    const { data } = context?.getImageData(0, 0, width, height) ?? { data: [] };
    return { ...size, point: busiest(data, width, height) };
  } catch {
    // Discord doesn't let other sites read its banners.
    return { ...size, point: { x: 0.5, y: 0.5 } };
  }
}
