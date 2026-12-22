import { expect, test } from '@playwright/test';
import { app, fits, signIn } from './helpers';

/** A quiet-then-loud tone as a WAV file. */
function wav(seconds: number) {
  const rate = 8000;
  const data = Buffer.alloc(44 + rate * seconds * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(data.length - 44, 40);
  for (let i = 0; i < rate * seconds; i++) {
    const loud = 0.15 + 0.75 * Math.abs(Math.sin((i / rate) * 1.3));
    data.writeInt16LE(Math.round(Math.sin(i / 3) * loud * 32000), 44 + i * 2);
  }
  return data;
}

test('a new sound is cut on its waveform', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/settings/sounds`);
  await page.getByRole('button', { name: 'Add a sound' }).click();
  const sheet = page.getByRole('dialog');
  await sheet
    .getByLabel(/^Choose a sound file/)
    .setInputFiles({ name: 'long clip.wav', mimeType: 'audio/wav', buffer: wav(6) });
  const start = sheet.getByRole('slider', { name: 'Start of the part' });
  const end = sheet.getByRole('slider', { name: 'End of the part' });
  await expect(end).toHaveAttribute('aria-valuenow', '6');
  await start.press('PageUp');
  await end.press('PageDown');
  await end.press('PageDown');
  await expect(sheet.getByText('1.0–4.0 s, 3.0 s long')).toBeVisible();

  // The whole part moves when it is dragged by its middle.
  const box = await end.locator('xpath=..').boundingBox();
  if (!box) throw new Error('The part is not on the page');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 3, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(sheet.getByText('3.0–6.0 s, 3.0 s long')).toBeVisible();
  expect(await fits(page)).toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cut-${test.info().project.name}.png` });

  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'long clip' });
  await expect(card).toContainText('3.0 s');

  await page.getByRole('button', { name: 'Change long clip' }).click();
  await sheet.getByRole('button', { name: 'Cut it shorter' }).click();
  await expect(end).toBeVisible();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete long clip?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(card).toHaveCount(0);
});
