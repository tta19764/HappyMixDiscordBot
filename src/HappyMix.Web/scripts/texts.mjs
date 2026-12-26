// Writes src/texts/{en,uk,ru}.json from the bot's .resx files, so the bot and the site share one set of texts.
// "npm run texts" writes them; "npm run texts:check" fails when they are out of date.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const resources = join(import.meta.dirname, '../../HappyMix.Bot/Resources/Web');
const output = join(import.meta.dirname, '../src/texts');
const check = process.argv.includes('--check');

/** Texts of the bot that the site uses too. The site's own start with "App_", mostly in App.*.resx, and lose it. */
const shared = new Set([
  'Activity_Title',
  'Availability',
  'Buy_Option_0',
  'Buy_Option_1',
  'Buy_Option_2',
  'Buy_Option_3',
  'Clips_Title',
  'Coins_Title',
  'Dev_Title',
  'Esports_Title',
  'Events',
  'Features_Title',
  'GameNews_Title',
  'Games_Title',
  'Inv_Title',
  'Lb_Title',
  'Play_Option_0',
  'Play_Option_1',
  'Play_Option_2',
  'Logs_Title',
  'Members_Title',
  'Newcomers_Title',
  'Polls_Title',
  'Profile_Title',
  'Settings',
  'Soundpad_Title',
  'Title_DotaWinrate_week',
  'Title_Games_week',
  'Title_Messages_week',
  'Title_Voice_week',
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((medal) => `Dota_Medal_${medal}`),
]);

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) =>
  text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (_, decimal, hex, name) =>
    name ? entities[name] : String.fromCodePoint(Number.parseInt(decimal ?? hex, decimal ? 10 : 16)),
  );

let stale = false;
for (const language of ['en', 'uk', 'ru']) {
  const texts = {};
  for (const file of readdirSync(resources).filter((name) => name.endsWith(`.${language}.resx`))) {
    const xml = readFileSync(join(resources, file), 'utf8');
    for (const [, key, value] of xml.matchAll(/<data name="([^"]+)"[^>]*>\s*<value>([^<]*)<\/value>/g)) {
      if (key.startsWith('App_') || shared.has(key)) texts[key.replace(/^App_/, '')] = decode(value);
    }
  }
  const missing = [...shared].filter((key) => !(key in texts));
  if (missing.length > 0) throw new Error(`${language}: missing ${missing.join(', ')}`);
  const json = `${JSON.stringify(Object.fromEntries(Object.entries(texts).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`;
  const path = join(output, `${language}.json`);
  if (!check) writeFileSync(path, json);
  else if (!existsSync(path) || readFileSync(path, 'utf8').replaceAll('\r\n', '\n') !== json) {
    stale = true;
    console.error(`${path} is out of date: run "npm run texts".`);
  }
}
if (stale) process.exit(1);
