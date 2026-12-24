const local = /^(localhost|127\.0\.0\.1|10\.0\.2\.2)$/;

/** The site's origin from what someone typed, or null. Only a local test server may do without https. */
export function readSite(text: string): string | null {
  const typed = text.trim();
  if (!typed) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
    if (!url.hostname || url.username || url.password) return null;
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local.test(url.hostname))) return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export const toBase64Url = (base64: string) => base64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
