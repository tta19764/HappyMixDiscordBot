import type { Page } from '@playwright/test';

export const server = '900000000000000001';
export const people = { oleh: '900000000000000101', anna: '900000000000000102' };
export const app = `/app/servers/${server}`;

export async function signIn(page: Page, user: keyof typeof people = 'oleh', language = 'en') {
  await page.request.post('/preview/signin', { form: { userId: people[user] } });
  const session = await (await page.request.get('/api/v1/session')).json();
  const headers = { RequestVerificationToken: session.csrfToken };
  await page.request.put('/api/v1/session/language', { headers, data: { language } });
  return headers;
}

/** The page never scrolls sideways. */
export const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
