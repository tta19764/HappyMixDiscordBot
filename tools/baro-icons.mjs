// Puts pictures from game-icons.net into the Barotrauma wiki:
//
//   node tools/baro-icons.mjs <folder with author/name.svg>
//
// Take the files from https://github.com/game-icons/icons, for every name in features/barotrauma/wikiIcons.ts. Only the
// white path of each is kept; its black square is left out. A new author must also be named in wikiIcons.ts.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2];
if (!from) throw new Error('Name the folder with the icons.');

// Exactly what the site gives out: anything else in a file, such as a script or a link, stops the tool.
const file =
  /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 512 512"><path d="M0 0h512v512H0z"\/><path fill="#fff" d="([\d\s.,\-aAcChHlLmMqQsStTvVzZ]+)"\/><\/svg>\s*$/;

// One digit after the point is plenty in a box of 512. Arcs keep all of them: their flags may stick to the numbers.
const shorter = (path) => (/a/i.test(path) ? path : path.replace(/\d*\.\d\d+/g, (number) => (+number).toFixed(1)));

const icons = {};
for (const author of readdirSync(from).sort()) {
  icons[author] = {};
  for (const name of readdirSync(join(from, author)).sort()) {
    const path = file.exec(readFileSync(join(from, author, name), 'utf8'))?.[1];
    if (!path) throw new Error(`${author}/${name} is not a plain icon.`);
    icons[author][name.replace('.svg', '')] = shorter(path);
  }
}
writeFileSync(
  new URL('../src/HappyMix.Web/src/features/barotrauma/wikiIcons.json', import.meta.url),
  `${JSON.stringify(icons, null, 2)}\n`,
);
