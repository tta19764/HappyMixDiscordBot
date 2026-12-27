// Puts the game's own pictures of items on one sheet for the Barotrauma wiki (features/barotrauma/items.webp):
//   node tools/baro-items.mjs "<folder of the game>"
// The developers allowed HappyMix to use the pictures of items, creatures and submarines (baro-creatures.mjs), and only those.
// Run it after baro-wiki.mjs. Needs "npm ci" in src/HappyMix.Web and Chrome.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { kid, prefabs } from './baro-game.mjs';

const web = join(import.meta.dirname, '../src/HappyMix.Web');
const { chromium } = createRequire(join(web, 'package.json'))('@playwright/test');
const wiki = JSON.parse(readFileSync(join(web, '../HappyMix.Application/Barotrauma/wiki.json'), 'utf8'));
const cell = 64;
const columns = 24;

const all = prefabs('item');
/** The item, then what it is a variant of, and so on. */
const line = (node, depth = 0) => {
  const base = depth < 5 && all.get(node?.at.variantof?.toLowerCase());
  return node ? [node, ...(base ? line(base, depth + 1) : [])] : [];
};
const say = (nodes, name) => nodes.find(({ at }) => at[name])?.at[name];

/** Where a picture is: a variant may change only a part of what its base says. */
function sprite(nodes, tag) {
  const own = nodes.flatMap((node) => {
    const at = kid(node, tag)?.at;
    return at ? [{ at, node }] : [];
  });
  const by = own.find(({ at }) => at.texture);
  if (!by) return undefined;
  const at = Object.assign({}, ...own.map((one) => one.at).reverse());
  const texture = at.texture.replace(/\\/g, '/');
  const file = [
    texture.startsWith('%ModDir%/') && join(by.node.folder, texture.slice(9)),
    texture.includes('/') && join(by.node.folder, texture),
    texture.includes('/') && join(process.argv[2], texture),
    join(by.node.from, texture),
  ].find((path) => path && existsSync(path));
  if (!file) return undefined;
  const [width, height] = (at.sheetelementsize ?? '').split(',').map(Number);
  const [column, row] = (at.sheetindex ?? '').split(',').map(Number);
  const sheet = height > 0 && row >= 0 && [column * width, row * height, width, height];
  return { file, from: sheet || at.sourcerect?.split(',').map(Number) };
}
/** "255,120,0", "0.5,0.5,0.5" or "#ffaa00"; without its opacity. */
function color(value) {
  if (!value) return undefined;
  if (/^#[\da-f]{6}/i.test(value)) return value.slice(0, 7);
  const parts = value.split(',').map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) return undefined;
  const whole = parts.some((part) => part > 1) ? 1 : 255;
  return `rgb(${parts.slice(0, 3).map((part) => Math.round(part * whole)).join()})`;
}

const found = [];
const without = [];
for (const { id } of wiki.items) {
  const nodes = line(all.get(id));
  const icon = sprite(nodes, 'inventoryicon');
  const picture = icon ?? sprite(nodes, 'sprite');
  // As in the game: what has no icon of its own keeps the color it has in the world.
  const paint = color(say(nodes, 'inventoryiconcolor')) ?? (icon ? undefined : color(say(nodes, 'spritecolor')));
  if (picture) found.push({ id, ...picture, paint });
  else without.push(id);
}

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.evaluate(
  ([width, height]) => {
    globalThis.sheet = Object.assign(document.createElement('canvas'), { width, height });
  },
  [columns * cell, Math.ceil(found.length / columns) * cell],
);
const files = Map.groupBy(
  found.map((one, index) => ({ ...one, index })),
  ({ file }) => file,
);
const empty = [];
for (const [file, items] of files)
  empty.push(
    ...(await page.evaluate(
      async ({ data, items, cell, columns }) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const to = globalThis.sheet.getContext('2d');
        to.imageSmoothingQuality = 'high';
        const empty = [];
        for (const { id, index, from, paint } of items) {
          let [x, y, width, height] = from ?? [0, 0, 0, 0];
          width ||= image.width;
          height ||= image.height;
          const cut = new OffscreenCanvas(width, height);
          const on = cut.getContext('2d', { willReadFrequently: true });
          on.drawImage(image, -x, -y);
          if (paint) {
            on.globalCompositeOperation = 'multiply';
            on.fillStyle = paint;
            on.fillRect(0, 0, width, height);
            on.globalCompositeOperation = 'destination-in';
            on.drawImage(image, -x, -y);
          }
          // Without the empty edges.
          const dots = on.getImageData(0, 0, width, height).data;
          let [left, top, right, bottom] = [width, height, -1, -1];
          for (let i = 3; i < dots.length; i += 4)
            if (dots[i] > 12) {
              const at = (i - 3) / 4;
              const [column, row] = [at % width, Math.floor(at / width)];
              left = Math.min(left, column);
              right = Math.max(right, column);
              top = Math.min(top, row);
              bottom = Math.max(bottom, row);
            }
          if (right < 0) {
            empty.push(id);
            continue;
          }
          [width, height] = [right - left + 1, bottom - top + 1];
          // Small ones grow a little; a dot stays free around each.
          const scale = Math.min((cell - 2) / Math.max(width, height), 2);
          const [w, h] = [width * scale, height * scale];
          to.drawImage(
            cut,
            left,
            top,
            width,
            height,
            (index % columns) * cell + (cell - w) / 2,
            Math.floor(index / columns) * cell + (cell - h) / 2,
            w,
            h,
          );
        }
        return empty;
      },
      { data: readFileSync(file).toString('base64'), items, cell, columns },
    )),
  );
if (empty.length) throw new Error(`Nothing is drawn for ${empty.join(' ')}`);
const data = await page.evaluate(() => globalThis.sheet.toDataURL('image/webp', 0.8));
await browser.close();
const picture = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
const folder = join(web, 'src/features/barotrauma');
writeFileSync(join(folder, 'items.webp'), picture);
writeFileSync(join(folder, 'items.json'), `${JSON.stringify({ columns, ids: found.map(({ id }) => id) }, null, 2)}\n`);
console.log(`${found.length} pictures, ${Math.round(picture.length / 1024)} KB`);
if (without.length) console.log(`No picture in the game: ${without.join(' ')}`);
