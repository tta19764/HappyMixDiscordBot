import type { QueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { AppState, Platform } from 'react-native';
import { pack, unpack } from './kept';

/** In the app's own folder, where other apps can't look and that no backup takes along. */
const file = () => new File(Paths.cache, 'screens.json');
// The browser build is only for looking at the screens while developing.
const works = Platform.OS !== 'web';
/** Another build may expect other answers from the server, so it starts empty. */
const build = String(Constants.platform?.android?.versionCode ?? Constants.expoConfig?.android?.versionCode ?? '');

/** Fills the screens with what they showed when the app was closed. */
export async function restore(queries: QueryClient) {
  if (!works) return;
  try {
    const saved = file();
    if (saved.exists) unpack(queries, await saved.text(), build);
  } catch {
    // Half a file or one of another version: everything loads anew.
    forgetScreens();
  }
}

/** Writes them down each time the app goes to the background; only while someone is signed in. */
export function keepScreens(queries: QueryClient) {
  if (!works) return () => {};
  const watch = AppState.addEventListener('change', (state) => {
    if (state !== 'background') return;
    try {
      file().writeSync(pack(queries, build));
    } catch {
      // A full phone: the next start loads everything anew.
    }
  });
  return () => watch.remove();
}

export function forgetScreens() {
  if (!works) return;
  try {
    const saved = file();
    if (saved.exists) saved.delete();
  } catch {
    // It is too old to be shown after a week anyway.
  }
}
