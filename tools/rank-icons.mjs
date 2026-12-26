// Draws the rank pictures of the site as PNG files for the emojis of the bot (Resources/Ranks). Run: node tools/rank-icons.mjs
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { chromium } = createRequire(`${root}src/HappyMix.Web/package.json`)('@playwright/test');
const site = `${root}src/HappyMix.Web/src/assets/games`;
const bot = `${root}src/HappyMix.Bot/Resources/Ranks`;
mkdirSync(bot, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (const file of readdirSync(site).filter((name) => /^(dota|faceit|lol)-/.test(name))) {
  const [name, ending] = file.split('.');
  const source = `data:image/${ending === 'svg' ? 'svg+xml' : ending};base64,${readFileSync(`${site}/${file}`).toString('base64')}`;
  const png = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const size = 96;
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    const scale = size / Math.max(image.width, image.height);
    const [width, height] = [image.width * scale, image.height * scale];
    pen.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    return canvas.toDataURL('image/png').split(',')[1];
  }, source);
  writeFileSync(`${bot}/${name}.png`, png, 'base64');
}
await browser.close();
