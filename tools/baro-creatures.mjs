// Puts the game's own pictures of creatures and submarines on sheets for the Barotrauma wiki
// (features/barotrauma/creatures.webp and submarines.webp):
//   node tools/baro-creatures.mjs "<folder of the game>"
// The developers allowed HappyMix to use the pictures of items (baro-items.mjs), creatures and submarines, and only those.
// Run it after baro-wiki.mjs. Needs "npm ci" in src/HappyMix.Web and Chrome.
//
// The game keeps a creature as a sheet of its parts and a list of joints. They are put together here the way the game
// does it: a part turns with the one it hangs on, within the limits of the joint, or stands as its swimming or walking says.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { files, game, kid, kids, plain, read, sources } from './baro-game.mjs';

const web = join(import.meta.dirname, '../src/HappyMix.Web');
const { chromium } = createRequire(join(web, 'package.json'))('@playwright/test');
const wiki = JSON.parse(readFileSync(join(web, '../HappyMix.Application/Barotrauma/wiki.json'), 'utf8'));
const out = join(web, 'src/features/barotrauma');
const cell = { width: 480, height: 240 };
const columns = 6;

/** What the files don't say, or say in a way that looks wrong when nothing moves. Degrees by the part's number. */
const poses = {
  // The game bends these legs by where the feet touch the floor.
  husk_chimera: {
    turn: {
      6: 30,
      7: -40,
      8: 0,
      19: 10,
      20: -62,
      21: -12, // back legs: down, up, down
      10: -55,
      11: 40,
      12: -85,
      16: -45,
      17: 58,
      18: -62,
      22: 100,
      23: 130,
      24: 375, // front legs
      13: 225,
      14: 285,
      15: 425, // the raised arm
    },
  },
  mudraptor_cyborg: { turn: { 6: 45, 10: 8, 26: 0 } },
};
/** People stand on their legs, one foot ahead, with their arms down; the game works that out from their steps. */
const person = {
  rightthigh: 24,
  rightleg: 2,
  rightfoot: 0,
  leftthigh: -10,
  leftleg: -32,
  leftfoot: -18,
  rightarm: -8,
  rightforearm: 12,
  righthand: 12,
  leftarm: 14,
  leftforearm: 34,
  lefthand: 34,
};

// ---- creatures
const beasts = new Map();
for (const [folder] of sources)
  for (const file of files(folder, 'character')) {
    const root = read(file);
    const node = root.tag === 'override' ? root.in[0] : root;
    beasts.set((node.at.speciesname ?? '').toLowerCase(), { node, folder: join(file, '..'), mod: folder });
  }
const number = (value, other = 0) => (Number.isFinite(Number.parseFloat(value)) ? Number.parseFloat(value) : other);
const pair = (value) => (value ?? '0,0').split(',').map(Number);
const yes = (value) => value?.toLowerCase() === 'true';
const xml = (folder) =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((file) => file.endsWith('.xml'))
        .map((file) => join(folder, file))
    : [];

function bones(id) {
  const own = beasts.get(id);
  const base = own.node.at.inherit ?? own.node.at.variantof;
  const path = kid(own.node, 'ragdoll')?.at.path;
  const file = path ? join(game, path) : xml(join(own.folder, 'Ragdolls'))[0];
  // A person who has turned has the body of any person.
  const from = file ? { ragdoll: read(file) } : bones(base?.toLowerCase() ?? 'human');
  // What the infection grows out of a head.
  const extra = !file && kid(own.node, 'huskappendage')?.at.path;
  if (extra) from.ragdoll = { ...from.ragdoll, in: [...from.ragdoll.in, ...read(join(game, extra)).in] };
  const moves = xml(join(own.folder, 'Animations')).map(read);
  return {
    ...from,
    mod: from.mod ?? own.mod,
    moves: moves.length ? moves : (from.moves ?? []),
    texture: own.node.at.texture || from.texture || from.ragdoll.at.texture,
  };
}
const find = (mod, texture) => {
  const path = texture.replace(/\\/g, '/').replace(/\[GENDER\]/i, 'male');
  const file = path.startsWith('%ModDir%/') ? join(mod, path.slice(9)) : join(game, path);
  if (!existsSync(file)) throw new Error(`No file ${file}`);
  return file;
};

function parts(id) {
  const { ragdoll, moves, texture, mod } = bones(id);
  const humanoid = beasts.get(id).node.at.humanoid?.toLowerCase() !== 'false';
  const pose = poses[id] ?? {};
  const walks = pose.walks ?? yes(ragdoll.at.canwalk ?? 'true');
  const move =
    moves.find(({ tag, at }) => (at.animationtype ?? tag).toLowerCase().endsWith(walks ? 'walk' : 'swimslow'))?.at ??
    moves[0]?.at ??
    {};
  // Swimming, the angles are from the way it goes, which is to the right here.
  const ahead = !walks && yes(move.rotatetowardsmovement ?? 'true') ? -90 : 0;
  const angle = (name) => (move[name] === undefined || move[name] === 'NaN' ? undefined : number(move[name]) + ahead);
  const feet = Object.fromEntries(
    (move.footangles ?? '')
      .split(',')
      .filter(Boolean)
      .map((one) => one.split(':').map(Number))
      .map(([limb, at]) => [limb, (at * 180) / Math.PI + ahead]),
  );
  const limbs = new Map(kids(ragdoll, 'limb').map((node) => [node.at.id, node]));
  const type = (node) => (node.at.type ?? '').toLowerCase();
  const main =
    [...limbs.values()].find((node) => type(node) === (ragdoll.at.mainlimb ?? 'torso').toLowerCase()) ??
    [...limbs.values()][0];
  const torso = [...limbs.values()].find((node) => type(node) === 'torso') ?? main;
  const turn = (type(torso) === 'torso' ? angle('torsoangle') : angle('headangle')) ?? 0;
  const stands = humanoid && [...limbs.values()].some((node) => type(node) === 'leftthigh');
  const wanted = (node) => {
    const own = pose.turn?.[node.at.id];
    if (own !== undefined) return own;
    if (stands && person[type(node)] !== undefined) return person[type(node)];
    if (number(node.at.constanttorque) > 0) return turn + number(node.at.constantangle);
    if (feet[node.at.id] !== undefined) return feet[node.at.id];
    const by = { head: 'headangle', torso: 'torsoangle', tail: 'tailangle' }[type(node)];
    return by && angle(by);
  };
  const joints = number(ragdoll.at.jointscale, 1);
  const size = number(ragdoll.at.limbscale, 1);
  const placed = new Map([[main.at.id, { x: 0, y: 0, turn: wanted(main) ?? turn }]]);
  const spin = ([x, y], degrees) => {
    const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
    return [x * cos - y * sin, x * sin + y * cos];
  };
  const open = [main.at.id];
  while (open.length) {
    const from = open.shift();
    for (const { at } of kids(ragdoll, 'joint')) {
      const back = at.limb2 === from;
      const to = back ? at.limb1 : at.limb2;
      if ((!back && at.limb1 !== from) || placed.has(to) || !limbs.has(to)) continue;
      const base = placed.get(from);
      const scale = joints * number(at.scale, 1);
      let bend = (wanted(limbs.get(to)) ?? base.turn) - base.turn;
      bend = ((((bend + 180) % 360) + 360) % 360) - 180;
      if (yes(at.limitenabled ?? 'true') && pose.turn?.[to] === undefined) {
        const limits = [number(at.lowerlimit, -Infinity), number(at.upperlimit, Infinity)].sort(
          (one, other) => one - other,
        );
        const [low, high] = back ? [-limits[1], -limits[0]] : limits;
        bend = Math.min(Math.max(bend, low), high);
      }
      const turned = base.turn + bend;
      const [ax, ay] = spin(pair(back ? at.limb2anchor : at.limb1anchor), base.turn);
      const [bx, by] = spin(pair(back ? at.limb1anchor : at.limb2anchor), turned);
      placed.set(to, { x: base.x + (ax - bx) * scale, y: base.y + (ay - by) * scale, turn: turned });
      open.push(to);
    }
  }
  const drawn = [];
  const depths = new Map();
  for (const [limb, at] of placed) {
    const node = limbs.get(limb);
    const sprite = kid(node, 'deformablesprite') ?? kid(node, 'sprite');
    if (!sprite || yes(node.at.hide) || pose.without?.includes(limb)) continue;
    const [x, y, width, height] = sprite.at.sourcerect.split(',').map(Number);
    const [ox, oy] = pair(sprite.at.origin ?? '0.5,0.5');
    depths.set(type(node), Math.min(depths.get(type(node)) ?? 1, number(sprite.at.depth)));
    const flips = [yes(node.at.mirrorhorizontally), yes(node.at.mirrorvertically)];
    const paint = [sprite.at.color, ragdoll.at.color].map(
      (color) => color?.split(',').map(Number) ?? [255, 255, 255, 255],
    );
    drawn.push({
      ...at,
      from: [x, y, width, height],
      origin: [ox, oy],
      flips,
      paint: [0, 1, 2, 3].map((index) => ((paint[0][index] ?? 255) * (paint[1][index] ?? 255)) / 255),
      scale: size * number(node.at.scale, 1) * number(ragdoll.at.texturescale, 1),
      depth: number(sprite.at.depth),
      inherits: (node.at.inheritlimbdepth ?? 'none').toLowerCase(),
      file: find(mod, sprite.at.texture || texture),
    });
  }
  for (const one of drawn)
    if (one.inherits !== 'none' && depths.has(one.inherits)) one.depth = depths.get(one.inherits) + 0.0000001;
  return drawn.sort((one, other) => other.depth - one.depth);
}

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
/** Draws one thing in the middle of its cell, without the empty edges; the pictures wait in the page. */
await page.evaluate(() => {
  globalThis.images = {};
  globalThis.load = async (name, data) => {
    globalThis.images[name] ??= await createImageBitmap(await (await fetch(data)).blob());
  };
  globalThis.build = (parts) => {
    const corners = parts.flatMap(({ x, y, turn, scale, from: [, , width, height], origin: [ox, oy], flips }) => {
      const [px, py] = [(flips[0] ? 1 - ox : ox) * width, (flips[1] ? 1 - oy : oy) * height];
      const [sin, cos] = [Math.sin((-turn * Math.PI) / 180), Math.cos((-turn * Math.PI) / 180)];
      return [
        [0, 0],
        [width, 0],
        [0, height],
        [width, height],
      ].map(([cx, cy]) => {
        const [dx, dy] = [(cx - px) * scale, (cy - py) * scale];
        return [x + dx * cos - dy * sin, -y + dx * sin + dy * cos];
      });
    });
    const [left, top, right, bottom] = [
      Math.min(...corners.map(([x]) => x)),
      Math.min(...corners.map(([, y]) => y)),
      Math.max(...corners.map(([x]) => x)),
      Math.max(...corners.map(([, y]) => y)),
    ];
    // As large as the textures are, up to what a canvas can take.
    const zoom = Math.min(
      Math.max(...parts.map(({ scale }) => 1 / scale)),
      4000 / Math.max(right - left, bottom - top),
    );
    const canvas = new OffscreenCanvas(Math.ceil((right - left) * zoom), Math.ceil((bottom - top) * zoom));
    const to = canvas.getContext('2d', { willReadFrequently: true });
    to.imageSmoothingQuality = 'high';
    for (const {
      x,
      y,
      turn,
      scale,
      from: [sx, sy, width, height],
      origin: [ox, oy],
      flips,
      paint,
      file,
    } of parts) {
      if (paint[3] < 1 || width < 1 || height < 1) continue;
      const cut = new OffscreenCanvas(width, height);
      const on = cut.getContext('2d');
      on.drawImage(globalThis.images[file], -sx, -sy);
      if (paint.slice(0, 3).some((value) => value < 255)) {
        on.globalCompositeOperation = 'multiply';
        on.fillStyle = `rgb(${paint.slice(0, 3).map(Math.round).join()})`;
        on.fillRect(0, 0, width, height);
        on.globalCompositeOperation = 'destination-in';
        on.drawImage(globalThis.images[file], -sx, -sy);
      }
      to.setTransform(zoom, 0, 0, zoom, (x - left) * zoom, (-y - top) * zoom);
      to.rotate((-turn * Math.PI) / 180);
      to.scale(scale * (flips[0] ? -1 : 1), scale * (flips[1] ? -1 : 1));
      to.globalAlpha = paint[3] / 255;
      to.drawImage(cut, -ox * width, -oy * height);
    }
    return canvas;
  };
  globalThis.fill = (image, canvas, x, y, width, height) => {
    const scale = Math.max(width / image.width, height / image.height);
    const [w, h] = [width / scale, height / scale];
    const to = canvas.getContext('2d');
    to.imageSmoothingQuality = 'high';
    to.drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h, x, y, width, height);
    return true;
  };
  globalThis.place = (picture, canvas, x, y, width, height) => {
    const on = picture.getContext('2d', { willReadFrequently: true });
    const dots = on.getImageData(0, 0, picture.width, picture.height).data;
    let [left, top, right, bottom] = [picture.width, picture.height, -1, -1];
    for (let row = 0, at = 3; row < picture.height; row++)
      for (let column = 0; column < picture.width; column++, at += 4)
        if (dots[at] > 40) {
          left = Math.min(left, column);
          right = Math.max(right, column);
          top = Math.min(top, row);
          bottom = Math.max(bottom, row);
        }
    if (right < 0) return false;
    let [w, h] = [right - left + 1, bottom - top + 1];
    const scale = Math.min((width - 4) / w, (height - 4) / h, 1);
    // Halving keeps thin lines when it gets much smaller.
    let from = new OffscreenCanvas(w, h);
    from.getContext('2d').drawImage(picture, -left, -top);
    while (w * 0.5 > (right - left + 1) * scale) {
      const next = new OffscreenCanvas(Math.ceil(w / 2), Math.ceil(h / 2));
      const smaller = next.getContext('2d');
      smaller.imageSmoothingQuality = 'high';
      smaller.drawImage(from, 0, 0, next.width, next.height);
      [from, w, h] = [next, next.width, next.height];
    }
    const [fw, fh] = [(right - left + 1) * scale, (bottom - top + 1) * scale];
    const to = canvas.getContext('2d');
    to.imageSmoothingQuality = 'high';
    to.drawImage(from, x + (width - fw) / 2, y + (height - fh) / 2, fw, fh);
    return true;
  };
});
const url = (file, kind = 'png') => `data:image/${kind};base64,${readFileSync(file).toString('base64')}`;
async function sheet(name, ids, draw) {
  await page.evaluate(
    ([width, height]) => {
      globalThis.sheet = Object.assign(document.createElement('canvas'), { width, height });
    },
    [columns * cell.width, Math.ceil(ids.length / columns) * cell.height],
  );
  for (const [index, id] of ids.entries())
    if (
      !(await draw(id, [
        (index % columns) * cell.width,
        Math.floor(index / columns) * cell.height,
        cell.width,
        cell.height,
      ]))
    )
      throw new Error(`Nothing is drawn for ${id}`);
  const data = await page.evaluate(() => globalThis.sheet.toDataURL('image/webp', 0.75));
  const picture = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
  writeFileSync(join(out, `${name}.webp`), picture);
  writeFileSync(join(out, `${name}.json`), `${JSON.stringify({ columns, ids }, null, 2)}\n`);
  console.log(`${ids.length} ${name}, ${Math.round(picture.length / 1024)} KB`);
}
await sheet(
  'creatures',
  wiki.creatures.map(({ id }) => id),
  async (id, at) => {
    const all = parts(id);
    for (const file of new Set(all.map((one) => one.file)))
      await page.evaluate(([file, data]) => globalThis.load(file, data), [file, url(file)]);
    return page.evaluate(([all, at]) => globalThis.place(globalThis.build(all), globalThis.sheet, ...at), [all, at]);
  },
);

// ---- submarines: the picture the game's own menu shows
const previews = new Map();
for (const [folder] of sources)
  for (const file of files(folder, 'submarine')) {
    const text = gunzipSync(readFileSync(file)).toString('utf8');
    const head = text.slice(0, text.indexOf('>'));
    const image = head.match(/previewimage="([^"]*)"/)?.[1];
    if (image) previews.set(plain(head.match(/\sname="([^"]*)"/)[1]).toLowerCase(), image);
  }
const shown = wiki.submarines.map(({ id }) => id).filter((id) => previews.has(id));
await sheet('submarines', shown, async (id, at) => {
  await page.evaluate(([id, data]) => globalThis.load(id, `data:image/png;base64,${data}`), [id, previews.get(id)]);
  return page.evaluate(([id, at]) => globalThis.fill(globalThis.images[id], globalThis.sheet, ...at), [id, at]);
});
const without = wiki.submarines.filter(({ id }) => !previews.has(id));
if (without.length) console.log(`No picture in the game: ${without.map(({ id }) => id).join(' ')}`);
await browser.close();
