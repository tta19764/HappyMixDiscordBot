// Reads the files of an installed Barotrauma, for baro-wiki.mjs and baro-items.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const game = process.argv[2];
if (!game) throw new Error(`Where is the game? node ${process.argv[1]} "<folder>"`);
export const dlc = join(game, 'DLC', 'Home & Harbor');

// ---- a small reader of XML: { tag, at: { attribute: value }, in: [children] }
export const plain = (text) =>
  text.replace(/&(lt|gt|quot|apos|amp|#\d+);/g, (_, name) =>
    name[0] === '#' ? String.fromCodePoint(+name.slice(1)) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[name],
  );
export function parse(text) {
  const root = { tag: '', at: {}, in: [], text: '' };
  const open = [root];
  const parts = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const [, close, tag, attributes, single, words] of text.matchAll(parts)) {
    const last = open.at(-1);
    if (words) last.text += words;
    else if (close) open.pop();
    else if (tag) {
      const node = { tag: tag.toLowerCase(), at: {}, in: [], text: '' };
      for (const [, name, one, two] of attributes.matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
        node.at[name.toLowerCase()] = plain(one ?? two);
      last.in.push(node);
      if (!single) open.push(node);
    }
  }
  return root.in[0];
}
export const read = (file) => parse(readFileSync(file, 'utf8'));
export const kids = (node, ...tags) => (node ? node.in.filter(({ tag }) => tags.includes(tag)) : []);
export const kid = (node, tag) => kids(node, tag)[0];
export const all = (node, tag) => node.in.flatMap((one) => [...(one.tag === tag ? [one] : []), ...all(one, tag)]);

// ---- what the game loads, by its own lists
export function files(folder, kind) {
  const content = existsSync(join(folder, 'filelist.xml')) ? join(folder, 'filelist.xml') : join(folder, 'Content/ContentPackages/Vanilla.xml');
  return all(read(content), kind).map(({ at }) => join(folder, at.file.replace('%ModDir%/', '').replace(/^Mods\/[^/]+\//, '')));
}
export const sources = [[game, false], [dlc, true]].filter(([folder]) => existsSync(folder));

/** Everything with an identifier, the newest one wins, as in the game. */
export function prefabs(kind) {
  const found = new Map();
  for (const [folder, extra] of sources)
    for (const file of files(folder, kind)) {
      const root = read(file);
      const override = (node) => (node.tag === 'override' ? node.in : [node]);
      const nodes = root.at.identifier && root.tag !== 'items' ? [root] : root.in.flatMap(override);
      for (const node of nodes)
        if (node.at.identifier) {
          const id = node.at.identifier.toLowerCase();
          found.set(id, { ...node, id, extra: found.get(id)?.extra ?? extra, folder, from: dirname(file) });
        }
    }
  return found;
}
