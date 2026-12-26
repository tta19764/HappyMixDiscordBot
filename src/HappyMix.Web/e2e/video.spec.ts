import { expect, type Page, test } from '@playwright/test';
import { app, fits, server, shot, signIn } from './helpers';

/** Three seconds of a ball that crosses the picture, recorded in the page. */
const record = (page: Page) =>
  page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 320 });
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas');
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => parts.push(data);
    const ended = new Promise((done) => {
      recorder.onstop = done;
    });
    recorder.start();
    const from = performance.now();
    for (let now = 0; now < 3000; now = performance.now() - from) {
      context.fillStyle = `hsl(${now / 10} 70% 25%)`;
      context.fillRect(0, 0, 640, 320);
      context.fillStyle = '#fc6';
      context.beginPath();
      context.arc(60 + (now / 3000) * 520, 160, 50, 0, 7);
      context.fill();
      await new Promise(requestAnimationFrame);
    }
    recorder.stop();
    await ended;
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });

/** What a browser makes of a picture on the server. */
const look = (page: Page, url: string) =>
  page.evaluate(async (address) => {
    const answer = await fetch(address);
    const type = answer.headers.get('content-type') ?? '';
    const decoder = new ImageDecoder({ data: await answer.arrayBuffer(), type });
    await decoder.tracks.ready;
    await decoder.completed;
    const track = decoder.tracks.selectedTrack;
    const count = track?.frameCount ?? 0;
    const canvas = new OffscreenCanvas(8, 4);
    const context = canvas.getContext('2d');
    const seen = new Set<string>();
    let duration = 0;
    for (let frameIndex = 0; frameIndex < count; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      duration += (image.duration ?? 0) / 1e6;
      context?.drawImage(image, 0, 0, 8, 4);
      seen.add(String(context?.getImageData(0, 0, 8, 4).data));
      image.close();
    }
    return { type, count, seen: seen.size, duration, repeats: track?.repetitionCount === Number.POSITIVE_INFINITY };
  }, url);

for (const [type, fallback] of [
  ['image/webp', false],
  ['image/gif', true],
] as const)
  test(`some seconds of a video become a background: ${type}`, async ({ page }) => {
    const headers = await signIn(page);
    // Safari can't write WebP and gives a PNG instead.
    if (fallback)
      await page.addInitScript(() => {
        const write = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (done) {
          write.call(this, done, 'image/png');
        };
      });
    const name = `Ball ${type.slice(6)}`;
    const url = `/api/v1/servers/${server}/backgrounds`;
    // Left over from a run that was stopped.
    for (const old of (await (await page.request.get(url)).json()).own)
      if (old.name === name) await page.request.delete(`${url}/${old.id}`, { headers });
    await page.goto(`${app}/settings`);
    await page.getByLabel('Choose a background').setInputFiles({
      name: `${name}.webm`,
      mimeType: 'video/webm',
      buffer: Buffer.from(await record(page), 'base64'),
    });
    const sheet = page.getByRole('dialog', { name: 'Choose the seconds to keep' });
    const end = sheet.getByRole('slider', { name: 'End of the part' });
    await expect(end).toBeVisible();
    await end.press('PageDown');
    await sheet.getByRole('slider', { name: 'Start of the part' }).press('ArrowRight');
    await expect(sheet.getByRole('button', { name: 'Use this part' })).toBeEnabled();
    expect(await fits(page)).toBe(true);
    if (!fallback) await shot(page, 'video-cut');
    await sheet.getByRole('button', { name: 'Use this part' }).click();
    await expect(sheet).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByLabel(`Name of ${name}`)).toBeVisible();

    const { id } = (await (await page.request.get(url)).json()).own.find((one: { name: string }) => one.name === name);
    const made = await look(page, `${url}/${id}/picture`);
    expect(made).toMatchObject({ type, repeats: true });
    // About 1.9 of the 3 seconds are left, and the pictures differ.
    expect(made.duration).toBeGreaterThan(1.4);
    expect(made.duration).toBeLessThan(2.4);
    expect(made.seen).toBeGreaterThan(made.count * 0.7);
    await page.request.delete(`${url}/${id}`, { headers });
  });

test('a file that only calls itself a video is refused', async ({ page }) => {
  await signIn(page);
  await page.goto(`${app}/settings`);
  await page
    .getByLabel('Choose a background')
    .setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') });
  const sheet = page.getByRole('dialog', { name: 'Choose the seconds to keep' });
  await expect(sheet.getByText(/^This browser can’t open the video/)).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Use this part' })).toBeDisabled();
});

test('a member puts some seconds of a video on their mini profile', async ({ page, isMobile }) => {
  await signIn(page, 'anna');
  await page.goto(app);
  if (isMobile) await page.getByRole('button', { name: 'More' }).last().click();
  await page.getByRole('button', { name: /^[^:]+ coins?$/ }).click();
  await page
    .getByRole('dialog', { name: /^Mini profile: / })
    .getByRole('button', { name: 'Change' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'My mini profile' });
  await sheet.getByLabel('Choose a picture: Background').setInputFiles({
    name: 'ball.webm',
    mimeType: 'video/webm',
    buffer: Buffer.from(await record(page), 'base64'),
  });
  const cut = page.getByRole('dialog', { name: 'Choose the seconds to keep' });
  await cut.getByRole('button', { name: 'Use this part' }).click();
  await expect(cut).toHaveCount(0, { timeout: 30_000 });
  const picture = sheet.getByRole('region', { name: 'How others see it' }).locator('img[src^="blob:"]').last();
  await expect.poll(() => picture.evaluate((shown: HTMLImageElement) => shown.naturalWidth)).toBe(640);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
});
