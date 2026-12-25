import { expect, type Page, test } from '@playwright/test';
import { app, fits, server, shot, signIn } from './helpers';

const names = ['Oleh', 'Kateryna'];

/** The tests don't load OpenStreetMap's pictures, unless someone looks at the page. */
const quiet = async (page: Page) => {
  if (!process.env.SHOTS) await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
};

test('places are on the map, are filtered and open with their reviews', async ({ page }) => {
  await quiet(page);
  await signIn(page);
  await page.goto(`${app}/places`);
  const main = page.getByRole('main');
  const list = main.getByRole('listitem');
  await expect(list.filter({ hasText: 'Coffee on Sumska' })).toBeVisible();
  await expect(main.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible();
  // From Lviv to Kharkiv, those in Kharkiv share a mark; pressing it brings them apart.
  const together = main.getByRole('button', { name: /places close together/ });
  await expect(together).toBeVisible();
  await expect(main.getByRole('region', { name: 'Map of places' }).getByRole('button', { name: 'Lviv' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'places', true);
  await together.click();
  const mark = main.getByRole('region').getByRole('button', { name: 'Old Hem' });
  await expect(mark).toBeVisible();
  await expect(mark).toHaveAccessibleName('Old Hem, Pub');

  await main.getByLabel('Type').selectOption('cafe');
  await expect(list.filter({ hasText: 'Old Hem' })).toHaveCount(0);
  await main.getByRole('region').getByRole('button', { name: 'Coffee on Sumska' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('The best raf in town', { exact: false })).toBeVisible();
  await expect(sheet.getByText('4.5')).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Open in Google Maps' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=49\.99/,
  );
  await shot(page, 'place');
  await expect(page).toHaveURL(/\/places\/[0-9a-f-]{36}$/);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
});

test('a place is added by a link, reviewed, changed and removed', async ({ page, context }, info) => {
  await quiet(page);
  await context.grantPermissions(['geolocation']);
  // Far from the samples, and each browser size elsewhere.
  const south = info.project.name === 'phone' ? 1 : 0;
  await context.setGeolocation({ latitude: 46.4 + south, longitude: 30.7 });
  await signIn(page);
  const name = `Beach ${names[south]} ${Date.now()}`;
  await page.goto(`${app}/places`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Add a place' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel('Google Maps link, or name and address').fill('https://maps.app.goo.gl/abc');
  await sheet.getByRole('button', { name: 'Find' }).click();
  await expect(sheet.getByLabel('Name', { exact: true })).toHaveValue('Kharkiv Zoo');
  await expect(sheet.locator('[data-picked]')).toBeVisible();
  const google = sheet.getByRole('link', { name: 'Look in Google Maps' });
  await expect(google).toHaveCount(0);
  await sheet.getByLabel('Google Maps link, or name and address').fill('square');
  await expect(google).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=square');
  await sheet.getByRole('button', { name: 'Find' }).click();
  await shot(page, 'place-find');
  await sheet.getByRole('button', { name: /^Freedom Square/ }).click();
  await expect(sheet.getByLabel('Name', { exact: true })).toHaveValue('Freedom Square');
  await sheet.getByRole('button', { name: 'I’m here now' }).click();
  await sheet.getByLabel('Name', { exact: true }).fill(name);
  await sheet.getByLabel('Type').selectOption('beach');
  await sheet.getByLabel('Price').selectOption('$');
  await sheet.getByRole('button', { name: '4 of 5 stars' }).click();
  await sheet.getByLabel('Review (optional)').fill('Warm water.');
  await sheet.getByText('Who was there too (optional)').click();
  await sheet.getByRole('button', { name: 'Anna' }).first().click();
  await shot(page, 'place-add');
  await sheet.getByRole('button', { name: 'Save' }).click();

  // It opens once it is there.
  await expect(sheet.getByRole('heading', { name })).toBeVisible();
  await expect(sheet.getByText('Warm water.')).toBeVisible();
  await expect(sheet.getByText(/^Together with Anna/)).toBeVisible();
  const { places } = {
    places: (await (await page.request.get(`/api/v1/servers/${server}/places`)).json()) as {
      name: string;
      latitude: number;
    }[],
  };
  expect(places.find((place) => place.name === name)?.latitude).toBeCloseTo(46.4 + south, 4);

  // Whoever was marked can say they weren't there.
  const address = page.url();
  await signIn(page, 'anna');
  await page.goto(address);
  await sheet
    .getByRole('button', { name: /^Actions for/ })
    .last()
    .click();
  await expect(page.getByRole('menuitem', { name: 'Remove the visit' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'I wasn’t there' }).click();
  await expect(sheet.getByText(/^Together with/)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'I was here too' }).click();
  await sheet.getByRole('button', { name: '2 of 5 stars' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('img', { name: '3 of 5 stars' })).toBeVisible();

  await signIn(page);
  await page.goto(address);
  await sheet.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Change the place' }).click();
  await sheet.getByLabel('Name', { exact: true }).fill(`${name} 2`);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('heading', { name: `${name} 2` })).toBeVisible();
  await sheet.getByRole('button', { name: `Actions for ${name} 2` }).click();
  await page.getByRole('menuitem', { name: 'Remove the place' }).click();
  await sheet.getByRole('button', { name: 'Remove the place' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(main.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
});

test('a press on the map picks a spot, and a place that is there is offered', async ({ page }) => {
  await quiet(page);
  await signIn(page, 'max');
  await page.goto(`${app}/places`);
  await page.getByRole('main').getByRole('button', { name: 'Add a place' }).click();
  const sheet = page.getByRole('dialog');
  const map = sheet.getByRole('application');
  await map.click({ position: { x: 20, y: 200 } });
  await expect(sheet.locator('[data-picked]')).toBeVisible();
  await sheet.getByLabel('Google Maps link, or name and address').fill('49.99885, 36.23391');
  await sheet.getByRole('button', { name: 'Find' }).click();
  await expect(sheet.getByText('Coffee on Sumska is already on the map here.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Add my visit there' }).click();
  await expect(sheet.getByRole('heading', { name: 'I was here too' })).toBeVisible();
  await expect(sheet.getByText('Coffee on Sumska')).toBeVisible();
});
