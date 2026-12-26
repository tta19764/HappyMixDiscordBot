import * as Crypto from 'expo-crypto';
import { getLocales } from 'expo-localization';
import * as WebBrowser from 'expo-web-browser';
import { useSyncExternalStore } from 'react';
import { signInPhone, signOutPhone } from '@/api/generated';
import { connect, onSignedOut, setApiLanguage } from './api';
import { readSite, toBase64Url } from './site';
import { storage } from './storage';
import { isLanguage, type Language } from './text';
import { isTheme, type Theme } from './theme';

interface Settings {
  status: 'starting' | 'out' | 'in';
  site: string;
  serverId: string | null;
  language: Language;
  theme: Theme;
  /** Whether to show what other people wear. */
  othersLooks: boolean;
  /** Whether the calendar shows what comes out from the watchlists. */
  releases: boolean;
}

/** What the browser is asked with; kept on the phone because Android may close the app meanwhile. */
interface Pending {
  site: string;
  verifier: string;
  state: string;
}

const returnAddress = 'happymix://signed-in';
const deviceLanguage = getLocales()[0]?.languageCode;
const builtInSite = readSite(process.env.EXPO_PUBLIC_SITE ?? '') ?? '';

let settings: Settings = {
  status: 'starting',
  site: builtInSite,
  serverId: null,
  language: isLanguage(deviceLanguage) ? deviceLanguage : 'en',
  theme: 'system',
  othersLooks: true,
  releases: true,
};
const listeners = new Set<() => void>();
function update(next: Partial<Settings>) {
  settings = { ...settings, ...next };
  setApiLanguage(settings.language);
  for (const listener of listeners) listener();
}

export const useSettings = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => settings,
    () => settings,
  );

export async function start() {
  const [token, site, serverId, language, theme, looks, releases] = await Promise.all(
    ['token', 'site', 'server', 'language', 'theme', 'looks', 'releases'].map((key) =>
      storage.get(key).catch(() => null),
    ),
  );
  const address = site || settings.site;
  if (token && address) connect(address, token);
  update({
    status: token && address ? 'in' : 'out',
    site: address,
    serverId: serverId ?? null,
    ...(isLanguage(language) ? { language } : {}),
    ...(isTheme(theme) ? { theme } : {}),
    othersLooks: looks !== 'off',
    releases: releases !== 'off',
  });
}

export function setLanguage(language: Language) {
  update({ language });
  void storage.set('language', language);
}
export function setTheme(theme: Theme) {
  update({ theme });
  void storage.set('theme', theme);
}
export function setOthersLooks(othersLooks: boolean) {
  update({ othersLooks });
  void storage.set('looks', othersLooks ? 'on' : 'off');
}
export function setReleases(releases: boolean) {
  update({ releases });
  void storage.set('releases', releases ? 'on' : 'off');
}
export function setServer(serverId: string) {
  update({ serverId });
  void storage.set('server', serverId);
}

const secret = async () => {
  const bytes = await Crypto.getRandomBytesAsync(32);
  return toBase64Url(btoa(String.fromCharCode(...bytes)));
};

/** Opens the site's sign-in in the phone's browser. True when it ended with a sign-in. */
export async function signIn(site: string) {
  const [verifier, state] = await Promise.all([secret(), secret()]);
  const challenge = toBase64Url(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
  );
  await storage.set('pending', JSON.stringify({ site, verifier, state } satisfies Pending));
  update({ site });
  const result = await WebBrowser.openAuthSessionAsync(
    `${site}/phone/sign-in?challenge=${challenge}&state=${state}`,
    returnAddress,
  );
  // On Android the link may have opened the app by itself, and signed-in.tsx is finishing or has finished.
  if (result.type !== 'success') return settings.status === 'in' || finishing !== undefined;
  const { searchParams } = new URL(result.url);
  return finishSignIn(searchParams.get('code'), searchParams.get('state'));
}

let finishing: { code: string; done: Promise<boolean> } | undefined;

/** Swaps the code for a token. The browser's answer and the opened link both come here, and a code works once. */
export function finishSignIn(code: string | null, state: string | null): Promise<boolean> {
  if (!code || !state) return Promise.resolve(false);
  if (finishing?.code !== code) finishing = { code, done: exchange(code, state) };
  return finishing.done;
}

async function exchange(code: string, state: string) {
  try {
    const saved = await storage.get('pending');
    if (!saved) return false;
    const pending = JSON.parse(saved) as Pending;
    // An answer nobody asked for: someone else's link.
    if (pending.state !== state) return false;
    await storage.remove('pending');
    connect(pending.site, '');
    const { data } = await signInPhone({ body: { code, verifier: pending.verifier }, throwOnError: true });
    await Promise.all([storage.set('token', data.token), storage.set('site', pending.site)]);
    connect(pending.site, data.token);
    update({ status: 'in', site: pending.site });
    return true;
  } catch {
    return false;
  }
}

const forgetting: (() => Promise<unknown>)[] = [];
/** Something else that has to go from the phone when the person signs out. */
export const onForget = (action: () => Promise<unknown>) => {
  forgetting.push(action);
};

async function forget() {
  connect(settings.site, '');
  update({ status: 'out', serverId: null });
  await Promise.all(['token', 'server', 'push'].map((key) => storage.remove(key)));
  await Promise.all(forgetting.map((action) => action().catch(() => undefined)));
}
onSignedOut(() => void forget());

/** Signs out here even without a connection; the site then forgets the unused token by itself. */
export async function signOut() {
  await signOutPhone({ throwOnError: true, signal: AbortSignal.timeout(5000) }).catch(() => undefined);
  await forget();
}
