import { expect, test } from '@playwright/test';
import { app, fits, people, saved, shot, signIn } from './helpers';

test('a role only for show is made, given and seen on the mini profile, then deleted', async ({ page }, {
  project,
}) => {
  const name = `Coach ${project.name}`;
  await signIn(page);
  await page.goto(`${app}/roles`);
  await expect(page.getByRole('button', { name: /^Moderator Staff/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, 'roles', true);
  await page.getByRole('button', { name: 'New role' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Only for show' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await sheet.getByRole('radio', { name: '#e91e63' }).check();
  await sheet.getByRole('checkbox', { name: 'Anna Shevchenko' }).check();
  await shot(page, 'role-new');
  await sheet.getByRole('button', { name: 'Create role' }).click();
  await expect(page.getByText('The role is created.')).toBeVisible();
  const line = page.getByRole('button', { name: new RegExp(`^${name}`) });
  await expect(line).toContainText('1 person');

  await page.goto(`${app}/people`);
  const tile = page.getByRole('button', { name: /Anna Shevchenko/ }).first();
  await expect(tile).toContainText('Moderator');
  await shot(page, 'roles-people', true);
  await tile.click();
  const card = page.getByRole('dialog', { name: /Anna Shevchenko/ });
  await expect(card.getByText(name)).toBeVisible();
  // Roles for alerts say nothing about her.
  await expect(card.getByText('CS2 pings')).toHaveCount(0);
  await shot(page, 'roles-card');

  await page.goto(`${app}/roles`);
  await line.click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByText('1 person will lose it.')).toBeVisible();
  await shot(page, 'role-delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('The role is deleted.')).toBeVisible();
  await expect(line).toHaveCount(0);
});

test('one member gets exactly the chosen rights, and loses them again', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/settings/members/${people.max}`);
  await page.getByRole('main').getByRole('link', { name: 'Roles and rights' }).click();
  await expect(page.getByRole('dialog', { name: /^Max/ })).toBeVisible();
  const sheet = page.getByRole('dialog');
  await shot(page, 'person-roles');
  await sheet.getByRole('button', { name: 'Rights', exact: true }).click();
  await sheet.getByText('People and order').click();
  await sheet.getByRole('checkbox', { name: 'Kick people' }).check();
  const outcome = sheet.getByRole('region', { name: 'What will change' });
  await expect(outcome).toContainText('Kick people');
  await shot(page, 'person-rights');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('The access is changed.')).toBeVisible();

  await page.goto(`${app}/roles/people`);
  const line = page.getByRole('button', { name: /Max/ });
  await expect(line).toContainText('1 strong right');
  await shot(page, 'roles-tab-people', true);
  await line.click();
  await sheet.getByRole('button', { name: 'Rights', exact: true }).click();
  await sheet.getByText('People and order').click();
  await expect(sheet.getByText(/^From: Max.* · HappyMix$/).first()).toBeVisible();
  await sheet.getByRole('checkbox', { name: 'Kick people' }).uncheck();
  await expect(outcome).toContainText('Their personal role goes');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(line).not.toContainText('strong right');
});

test('advice finds repeated and unused roles, and can be put aside', async ({ page }) => {
  await signIn(page, 'oleh', 'uk');
  await page.goto(`${app}/roles/advice`);
  await expect(page.getByRole('heading', { name: 'Ролі, що повторюються' })).toBeVisible();
  await shot(page, 'roles-advice-uk', true);
  await signIn(page);
  await page.reload();
  expect(await fits(page)).toBe(true);
  const item = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Chat helper' }) });
  await item.getByRole('button', { name: 'Merge' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Chat helper', { exact: true }).last()).toBeVisible();
  await shot(page, 'roles-merge');
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  const unused = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Summer cup 2025' }) });
  await unused.getByRole('button', { name: 'Leave as is' }).click();
  await expect(page.getByText('This advice won’t come up again.')).toBeVisible();
  await page.getByText(/^Left as they are/).click();
  await saved(page, '/roles/advice', () => unused.getByRole('button', { name: 'Show again' }).click());
  await expect(unused.getByRole('button', { name: 'Leave as is' })).toBeVisible();
});

test('the page is for administrators', async ({ page }) => {
  await signIn(page, 'max');
  expect((await page.request.get(`${app.replace('/app', '/api/v1')}/roles`)).status()).toBe(403);
});
