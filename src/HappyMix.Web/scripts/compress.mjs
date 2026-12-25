// Leaves compressed copies next to the built scripts and styles; the bot sends those (SitePages.cs).
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const folder = new URL('../../HappyMix.Bot/spa/assets/', import.meta.url);
const files = (await readdir(folder)).filter((name) => /\.(js|css|svg)$/.test(name));
await Promise.all(
  files.map(async (name) => {
    const data = await readFile(new URL(name, folder));
    if (data.length < 1000) return;
    const copies = {
      br: await promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }),
      gz: await promisify(gzip)(data, { level: 9 }),
    };
    for (const [ending, copy] of Object.entries(copies)) await writeFile(new URL(`${name}.${ending}`, folder), copy);
  }),
);
