import { expect, type Page, test } from '@playwright/test';
import { app, fits, people, server, signIn } from './helpers';

const members = `${app}/groups/75dc5a01-1239-471b-8bcc-e860dc150bae/members`;

test('a name opens the mini profile', async ({ page }) => {
  await signIn(page);
  await page.goto(members);
  const card = page.getByRole('dialog', { name: /^Mini profile: / });
  await page.getByRole('main').getByRole('listitem').getByRole('button', { name: 'Ihor' }).first().click();
  await expect(card.getByRole('link', { name: 'Profile' })).toHaveAttribute(
    'href',
    new RegExp(`^/app/servers/${server}/people/\\d+$`),
  );
  await expect(card.getByText('Groups you share')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
});

/** The area with one's own name: at the bottom of the menu, or under More on a phone. */
async function openMine(page: Page) {
  const more = page.getByRole('button', { name: 'More' });
  if (test.info().project.name === 'phone') await more.last().click();
  await page.getByRole('button', { name: /^[^:]+ coins?$/ }).click();
  return page.getByRole('dialog', { name: /^Mini profile: / });
}

test('a member decides what their mini profile shows', async ({ page }) => {
  // Not the person who usually looks at the preview.
  await signIn(page, 'anna');
  await page.goto(app);
  const url = `/api/v1/servers/${server}/members/${people.anna}/card`;
  const before = (await (await page.request.get(url)).json()).mine;
  try {
    await (await openMine(page)).getByRole('button', { name: 'Change' }).click();
    const sheet = page.getByRole('dialog', { name: 'My mini profile' });
    const preview = sheet.getByRole('region', { name: 'How others see it' });
    await expect(preview.getByText('Groups', { exact: true })).toBeVisible();
    await sheet.getByLabel('A few words about you').fill('Support main');
    await sheet.getByRole('radio', { name: 'Green' }).check();
    await sheet.getByRole('switch', { name: /^Groups you share/ }).click();
    await expect(preview.getByText('Support main')).toBeVisible();
    await expect(preview.getByText('Groups', { exact: true })).toHaveCount(0);

    const picture = await page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 400 });
      canvas.getContext('2d')?.fillRect(0, 0, 400, 400);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    });
    await sheet
      .getByLabel('Choose a picture: Background')
      .setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') });
    await expect(preview.locator('canvas')).toBeVisible();
    expect(await fits(page)).toBe(true);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toHaveCount(0);

    const image = (await openMine(page)).locator('img[src*="/card/picture?v="]');
    await expect.poll(() => image.evaluate((shown: HTMLImageElement) => shown.naturalWidth)).toBe(960);

    // Someone else sees the words and the picture, and not the groups.
    await signIn(page);
    const seen = await (await page.request.get(url)).json();
    expect(seen).toMatchObject({ about: 'Support main', color: 'mint', groups: [], mine: null });
    expect(seen.pictureAt).toBeTruthy();
  } finally {
    const headers = await signIn(page, 'anna');
    await page.request.put(`/api/v1/servers/${server}/card`, { headers, data: before });
    await page.request.delete(`/api/v1/servers/${server}/card/picture`, { headers });
  }
});
