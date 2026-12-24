import { Directory } from 'expo-file-system';
import { client } from '@/api/generated/client.gen';
import { ApiError, headers } from '../api';
import type { LogChoice } from '../queries';

/** Saves the log as a file in a folder one picks. The browser can't fetch it: the address needs the app's token. */
export async function saveLogFile(serverId: string, choice: LogChoice) {
  // Without a folder there is nothing to do; Android's picker rejects when it is closed.
  const folder = await Directory.pickDirectoryAsync().catch(() => undefined);
  if (!folder) return false;
  const query = new URLSearchParams(
    Object.entries(choice).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]])),
  );
  const response = await fetch(`${client.getConfig().baseUrl}/api/v1/servers/${serverId}/logs/file?${query}`, {
    headers: headers(),
    credentials: 'omit',
  });
  if (!response.ok) throw new ApiError(response.status);
  const type = response.headers.get('content-type')?.split(';')[0] ?? 'text/plain';
  const name = /filename="?([^";]+)/.exec(response.headers.get('content-disposition') ?? '')?.[1];
  const text = await response.text();
  await folder.createFile(name ?? `happymix-log-${new Date().toISOString().slice(0, 10)}.txt`, type).write(text);
  return true;
}
