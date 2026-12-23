import { expect, type Page } from '@playwright/test';

export const server = '900000000000000001';
export const people = { oleh: '900000000000000101', anna: '900000000000000102', max: '900000000000000103' };
export const app = `/app/servers/${server}`;

export async function signIn(page: Page, user: keyof typeof people = 'oleh', language = 'en') {
  await page.request.post('/preview/signin', { form: { userId: people[user] } });
  const session = await (await page.request.get('/api/v1/session')).json();
  const headers = { RequestVerificationToken: session.csrfToken };
  await page.request.put('/api/v1/session/language', { headers, data: { language } });
  return headers;
}

/** The address of a sample group; its id differs in every sample database. */
export async function groupHref(page: Page, name: string) {
  const { groups } = await (await page.request.get(`/api/v1/servers/${server}/groups`)).json();
  return `${app}/groups/${groups.find((group: { name: string }) => group.name === name).id}`;
}

/** A choice shows at once. Before leaving the page, wait until the server has it, or it may be lost. */
export async function saved(page: Page, path: string, press: () => Promise<void>) {
  const answer = page.waitForResponse((one) => one.request().method() === 'PUT' && one.url().endsWith(path));
  await press();
  expect((await answer).ok()).toBe(true);
}

/** The page never scrolls sideways. */
export const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** A picture for looking at, when SHOTS names a folder. */
export async function shot(page: Page, name: string, fullPage = false) {
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${page.viewportSize()?.width}.png`, fullPage });
}
