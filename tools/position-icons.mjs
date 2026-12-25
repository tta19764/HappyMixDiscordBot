// Dota's position icons. Given a folder with role1.png to role5.png from the game's files
// (panorama/images/rank_tier_icons/handicap: safelane, midlane, offlane, softsupport, hardsupport), it trims them for the
// site and the app; then it draws the bot's emojis from those: white on a dark tile, to be seen on light and dark Discord.
// Run in src/HappyMix.Web: node ../../tools/position-icons.mjs [folder]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(`${process.cwd()}/package.json`)('@playwright/test');
const root = fileURLToPath(new URL('..', import.meta.url));
const site = `${root}src/HappyMix.Web/src/assets/roles`;
const bot = `${root}src/HappyMix.Bot/Resources/Dota`;
const from = process.argv[2];
for (const folder of [site, bot]) mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const draw = (file, size, space, tile) =>
  page.evaluate(
    async ([data, size, space, tile]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const { width, height } = image;
      const canvas = new OffscreenCanvas(width, height);
      const pen = canvas.getContext('2d');
      pen.drawImage(image, 0, 0);
      const pixels = pen.getImageData(0, 0, width, height).data;
      let [left, top, right, bottom] = [width, height, 0, 0];
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          if (pixels[(y * width + x) * 4 + 3] > 8)
            [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
      const out = document.createElement('canvas');
      out.width = out.height = size;
      const to = out.getContext('2d');
      if (tile) {
        to.fillStyle = tile;
        to.beginPath();
        to.roundRect(0, 0, size, size, size * 0.2);
        to.fill();
      }
      const scale = (size - space * 2) / Math.max(right - left, bottom - top);
      const [w, h] = [(right - left) * scale, (bottom - top) * scale];
      to.imageSmoothingQuality = 'high';
      to.drawImage(image, left, top, right - left, bottom - top, (size - w) / 2, (size - h) / 2, w, h);
      return out.toDataURL('image/png').split(',')[1];
    },
    [readFileSync(file).toString('base64'), size, space, tile],
  );
for (let position = 1; position <= 5; position++) {
  const icon = `${site}/pos${position}.png`;
  if (from) writeFileSync(icon, await draw(`${from}/role${position}.png`, 80, 1), 'base64');
  writeFileSync(`${bot}/pos${position}.png`, await draw(icon, 96, 14, '#3b4252'), 'base64');
}
await browser.close();
