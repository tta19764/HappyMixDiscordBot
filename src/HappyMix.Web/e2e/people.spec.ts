import { expect, type Page, test } from '@playwright/test';
import { app, fits, groupHref, people, server, shot, signIn } from './helpers';

test('a name opens the mini profile', async ({ page }) => {
  await signIn(page);
  await page.goto(`${await groupHref(page, 'Dota squad')}/members`);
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
    await sheet.getByRole('group', { name: 'Color', exact: true }).getByRole('radio', { name: 'Green' }).check();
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
    await expect(preview.locator('img[src^="blob:"]')).toBeVisible();
    expect(await fits(page)).toBe(true);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toHaveCount(0);

    const image = (await openMine(page)).locator('img[src*="/card/picture?v="]');
    await expect.poll(() => image.evaluate((shown: HTMLImageElement) => shown.naturalWidth)).toBe(400);

    // Someone else sees the words and the picture, and not the groups.
    await signIn(page);
    const seen = await (await page.request.get(url)).json();
    expect(seen).toMatchObject({ about: 'Support main', color: 'mint', groups: [], mine: null });
    expect(seen.pictureAt).toBeTruthy();

    // The list of members has the background too.
    await page.goto(`${app}/people`);
    const tile = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Anna' }).first();
    await tile.scrollIntoViewIfNeeded();
    const shown = tile.locator('img[src*="/card/picture?v="]');
    await expect.poll(() => shown.evaluate((one: HTMLImageElement) => one.naturalWidth)).toBe(400);
    expect(await fits(page)).toBe(true);
    await shot(page, 'members', true);
  } finally {
    const headers = await signIn(page, 'anna');
    await page.request.put(`/api/v1/servers/${server}/card`, { headers, data: before });
    await page.request.delete(`/api/v1/servers/${server}/card/picture`, { headers });
  }
});

test('a GIF moves behind the whole profile, and an administrator can take it away', async ({ page }) => {
  await signIn(page, 'anna');
  await page.goto(app);
  const url = `/api/v1/servers/${server}/members/${people.anna}/card`;
  const before = (await (await page.request.get(url)).json()).mine;
  try {
    await (await openMine(page)).getByRole('button', { name: 'Change' }).click();
    const sheet = page.getByRole('dialog', { name: 'My mini profile' });
    // The preview's people have no banner in Discord.
    await expect(sheet.getByRole('switch', { name: /^Use my Discord banner/ })).toBeDisabled();
    await sheet.getByLabel('Choose a picture: Background').setInputFiles('e2e/moving.gif');
    const mover = sheet.getByRole('img', { name: /^Drag the picture/ });
    await mover.focus();
    // It moves only once the picture has loaded, which nothing on the page tells.
    const picture = mover.locator('img');
    const middle = await picture.getAttribute('style');
    await expect(async () => {
      await page.keyboard.press('ArrowUp');
      expect(await picture.getAttribute('style')).not.toBe(middle);
    }).toPass();
    await sheet.getByRole('slider', { name: 'Zoom' }).fill('150');
    await sheet.getByRole('button', { name: 'Behind everything' }).click();
    const [first, second] = [
      sheet.getByRole('group', { name: 'Color', exact: true }),
      sheet.getByRole('group', { name: 'Second color' }),
    ];
    await first.getByRole('radio', { name: 'Violet' }).check();
    await second.getByRole('radio', { name: 'Coral' }).check();
    expect(await fits(page)).toBe(true);
    await shot(page, 'card-edit-gif');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toHaveCount(0);

    const saved = await (await page.request.get(url)).json();
    expect(saved).toMatchObject({ color: 'violet', color2: 'coral', full: true, place: { x: 0.5, zoom: 1.5 } });
    expect(saved.place.y).toBeLessThan(0.5);
    const file = await page.request.get(`${url}/picture`);
    expect(file.headers()['content-type']).toBe('image/gif');
    const card = await openMine(page);
    await expect(card.locator('img[src*="/card/picture?v="]')).toBeVisible();
    await expect(card).toHaveCSS('opacity', '1');
    await shot(page, 'card-gif');

    // With less motion it stands still on its first frame.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(card.locator('canvas')).toBeVisible();
    await expect(card.locator('img[src*="/card/picture?v="]')).toBeHidden();
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    await signIn(page);
    await page.goto(`${app}/people/${people.anna}`);
    await expect(page.locator('main img[src*="/card/picture?v="]')).toBeVisible();
    expect(await fits(page)).toBe(true);
    await shot(page, 'profile-gif');
    await page.getByRole('button', { name: 'Remove their picture' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove their picture' }).click();
    await expect(page.locator('main img[src*="/card/picture?v="]')).toHaveCount(0);
    expect(await (await page.request.get(url)).json()).toMatchObject({ pictureAt: null, full: false, color: 'violet' });
  } finally {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const headers = await signIn(page, 'anna');
    await page.request.put(`/api/v1/servers/${server}/card`, { headers, data: before });
    await page.request.delete(`/api/v1/servers/${server}/card/picture`, { headers });
  }
});

test('nameplates and fonts show where people are listed', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/people`);
  await expect(page.locator('main .look-plate').first()).toBeVisible();
  await expect(page.locator('main [class*="look-font-"]').first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'people-plates');
  await page.goto(`${app}/coins/looks`);
  for (const name of ['Name fonts', 'Nameplates']) await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('heading', { name: 'Name fonts' }).scrollIntoViewIfNeeded();
  expect(await fits(page)).toBe(true);
  await shot(page, 'looks-fonts');
});

test('an administrator adds a background and a member puts it on', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one background is enough');
  const headers = await signIn(page);
  const url = `/api/v1/servers/${server}/backgrounds`;
  // Left over from a run that was stopped.
  for (const { id, name } of (await (await page.request.get(url)).json()).own)
    if (['moving', 'Our base'].includes(name)) await page.request.delete(`${url}/${id}`, { headers });
  await page.goto(`${app}/settings`);
  const section = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Backgrounds for profiles' }) });
  await section.getByLabel('Choose a background').setInputFiles('e2e/moving.gif');
  const name = section.getByLabel('Name of moving');
  await expect(name).toBeVisible();
  await name.fill('Our base');
  await name.press('Enter');
  await expect(section.getByLabel('Name of Our base')).toBeVisible();
  await section.scrollIntoViewIfNeeded();
  await shot(page, 'backgrounds-settings');

  await page.goto(app);
  await (await openMine(page)).getByRole('button', { name: 'Change' }).click();
  const sheet = page.getByRole('dialog', { name: 'My mini profile' });
  await sheet.getByRole('radio', { name: 'Our base' }).check();
  await expect(
    sheet.getByRole('region', { name: 'How others see it' }).locator('img[src*="/backgrounds/"]'),
  ).toBeVisible();
  await shot(page, 'backgrounds-choose');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect((await openMine(page)).locator('img[src*="/backgrounds/"]')).toBeVisible();

  await page.goto(`${app}/settings`);
  await section.getByRole('button', { name: 'Remove Our base' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(name).toHaveCount(0);
  await expect(section.getByLabel('Name of Our base')).toHaveCount(0);
  await page.goto(app);
  await expect((await openMine(page)).locator('img[src*="/backgrounds/"]')).toHaveCount(0);
});
