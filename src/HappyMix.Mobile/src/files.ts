import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { Platform } from 'react-native';
import type { ProblemDetails } from '@/api/generated';
import { client } from '@/api/generated/client.gen';
import { move, type Placement, place, type Size } from '@/components/crop';
import { isMoving } from '@/people/moving';
import { ApiError, headers } from './api';

/** A file on the phone. */
export interface LocalFile {
  uri: string;
  type: string;
  name?: string;
}
export type LocalPicture = LocalFile & Size;

export const megabyte = 1024 * 1024;
export const middle: Placement = { x: 0.5, y: 0.5, zoom: 1 };

const bytesOf = async (uri: string) =>
  Platform.OS === 'web' ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : new File(uri).bytes();

/** What is written in a small text file. */
export const textOf = async ({ uri }: LocalFile) => new TextDecoder().decode(await bytesOf(uri));

/** The generated client only sends text, so files ask the server themselves. */
async function send<R>(url: string, method: 'PUT' | 'POST', body: BodyInit, type?: string) {
  const response = await fetch(`${client.getConfig().baseUrl}${url}`, {
    method,
    headers: { ...headers(), ...(type && { 'Content-Type': type }) },
    body,
    credentials: 'omit',
  });
  const text = await response.text();
  let answer: unknown;
  try {
    answer = text ? JSON.parse(text) : undefined;
  } catch {
    // A proxy's own page says nothing useful.
  }
  if (!response.ok) throw new ApiError(response.status, answer as ProblemDetails | undefined);
  return answer as R;
}

/** Sends a file as it is. */
export const sendFile = async <R = unknown>(url: string, file: LocalFile, method: 'PUT' | 'POST' = 'PUT') =>
  send<R>(url, method, (await bytesOf(file.uri)) as unknown as BodyInit, file.type);

/** Sends a form with files in it; what is undefined stays out. */
export async function sendForm<R = unknown>(
  url: string,
  fields: Record<string, string | number | boolean | LocalFile | undefined>,
  method: 'PUT' | 'POST',
) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (typeof value !== 'object') form.append(name, String(value));
    else if (Platform.OS === 'web') form.append(name, await (await fetch(value.uri)).blob(), value.name ?? 'file');
    else form.append(name, new File(value.uri) as unknown as Blob);
  }
  return send<R>(url, method, form);
}

/** A still picture as WebP, not larger than it needs to be. */
export async function flat(uri: string, most = 1600): Promise<LocalPicture> {
  const full = await ImageManipulator.manipulate(uri).renderAsync();
  const scale = Math.min(1, most / Math.max(full.width, full.height));
  const small =
    scale < 1
      ? await ImageManipulator.manipulate(full)
          .resize({ width: Math.max(1, Math.round(full.width * scale)) })
          .renderAsync()
      : full;
  const saved = await small.saveAsync({ format: SaveFormat.WEBP, compress: 0.88 });
  return { uri: saved.uri, width: saved.width, height: saved.height, type: 'image/webp' };
}

/** Exactly the part of a picture that shows in a frame, in the frame's size. */
export async function cropped(picture: LocalPicture, frame: Size, at: Placement): Promise<LocalFile> {
  const drawn = place(picture, frame, at);
  const scale = picture.width / drawn.width;
  const within = (value: number, most: number) => Math.min(most, Math.max(0, Math.round(value)));
  const originX = within(-drawn.left * scale, picture.width - 1);
  const originY = within(-drawn.top * scale, picture.height - 1);
  const result = await ImageManipulator.manipulate(picture.uri)
    .crop({
      originX,
      originY,
      width: Math.max(1, within(frame.width * scale, picture.width - originX)),
      height: Math.max(1, within(frame.height * scale, picture.height - originY)),
    })
    .resize(frame)
    .renderAsync();
  const { uri } = await result.saveAsync({ format: SaveFormat.WEBP, compress: 0.9 });
  return { uri, type: 'image/webp' };
}

export { move };

export type PickProblem = 'notPicture' | 'tooLarge';
export interface PickedPicture {
  /** What is sent: a moving picture as it is, any other as a small WebP. */
  picture: LocalPicture;
  /** It moved, but only a still picture may be used. */
  stopped: boolean;
}

/** Asks for a picture. Nothing comes back when nobody chose one. */
export async function pickPicture({
  moving = false,
  megabytes = 10,
  most,
}: {
  /** Whether a GIF may keep moving. */
  moving?: boolean;
  megabytes?: number;
  most?: number;
} = {}): Promise<PickedPicture | PickProblem | undefined> {
  const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const asset = assets?.[0];
  if (!asset) return undefined;
  try {
    const bytes = await bytesOf(asset.uri);
    const moves = isMoving(bytes.subarray(0, 21));
    if (moves && moving) {
      if (bytes.length > megabytes * megabyte) return 'tooLarge';
      const type = bytes[0] === 0x47 ? 'image/gif' : 'image/webp';
      return {
        picture: { uri: asset.uri, type, width: asset.width, height: asset.height, name: asset.fileName ?? undefined },
        stopped: false,
      };
    }
    // Opening it also tells whether it is a picture at all.
    const picture = { ...(await flat(asset.uri, most)), name: asset.fileName ?? undefined };
    return { picture, stopped: moves };
  } catch {
    return 'notPicture';
  }
}

/** Asks for any file of some kinds, such as audio/*. */
export async function pickFile(type: string | string[]): Promise<(LocalFile & { size?: number }) | undefined> {
  const { assets } = await getDocumentAsync({ type, copyToCacheDirectory: true });
  const asset = assets?.[0];
  return (
    asset && { uri: asset.uri, type: asset.mimeType ?? 'application/octet-stream', name: asset.name, size: asset.size }
  );
}
