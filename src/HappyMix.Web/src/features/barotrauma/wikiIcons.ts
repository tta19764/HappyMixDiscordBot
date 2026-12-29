import creatures from './creatures.json';
import items from './items.json';
import submarines from './submarines.json';
import type { EntryKind, Part, Wiki } from './wiki';
import drawn from './wikiIcons.json';

/** The pictures by who drew them, then by name; tools/baro-icons.mjs puts them there. */
type Drawn = typeof drawn;
export type WikiIcon = { [Author in keyof Drawn]: keyof Drawn[Author] }[keyof Drawn];

const paths = Object.assign({}, ...Object.values(drawn)) as Record<WikiIcon, string>;
/** One path in a box of 512 by 512. */
export const pathOf = (icon: WikiIcon) => paths[icon];

/** The names the authors go by on game-icons.net. */
const names: Record<keyof Drawn, string> = {
  andymeneely: 'Andy Meneely',
  'caro-asercion': 'Caro Asercion',
  delapouite: 'Delapouite',
  faithtoken: 'Faithtoken',
  lorc: 'Lorc',
  sbed: 'Sbed',
  skoll: 'Skoll',
  zeromancer: 'Zeromancer',
};
export const iconCredits = {
  authors: Object.values(names).join(', '),
  site: 'https://game-icons.net',
  license: 'https://creativecommons.org/licenses/by/3.0/',
};

type Entries = Partial<Record<WikiIcon, string>>;

/** Which things a picture stands for; what is in none of these lists gets the picture of its kind. */
const talents: Entries = {
  bullseye: 'bountyhunter tastytarget',
  'cargo-crate': 'logisticsexpert mailman scavenger',
  'graduate-cap': 'prodigy egghead peerlearning graduationceremony phdinnuclearphysics journeyman',
  'team-idea': 'inspirationalleader inspiringpresence trickledown playingcatchup',
  'rank-3': 'veteran bootcamp warlord',
  trade: 'travelingtradesman networking blackmarketgenes labcontacts',
  'ship-wheel': 'emergencymaneuvers helmsman apprenticeship_captain',
  cigar: 'sailorwithnoname',
  'shaking-hands': 'camaraderie loyalassistant family',
  'sinking-ship': 'downwiththeship salvagecrew',
  revolver: 'gunsmith quickdraw bigguns',
  'musical-notes': 'steadytune',
  'wolf-head': 'lonewolf',
  'police-badge': 'deputy protectandserve apprenticeship_security',
  'beer-bottle': 'drunkensailor',
  megaphone: 'leadingbyexample affiliation yourreputation campaigning',
  'ribbon-medal': 'commendations',
  medal: 'figurehead',
  'open-book': 'warstories starterquest',
  'medical-pack':
    'firstaidtraining emergencyresponse medicalcompanion apprenticeship_doctor medicalexpertise medicalassistance',
  sprint: 'physicalconditioning skedaddle gunrunner',
  biceps: 'swole buff supersoldiers iamthatguy heavylifting firemanscarry',
  'ammo-box': 'weaponsmith weaponartisan armsrace',
  handcuffs: 'bythebook',
  dynamite: 'dontpushit',
  bullets: 'munitionsexpertise militaryapplications',
  'airtight-hatch': 'boardingparty',
  'harpoon-chain': 'slayer',
  'diving-helmet': 'easyturtle',
  swimfins: 'daringdolphin',
  crosshair: 'specops commando',
  'riot-shield': 'pacificationkit foolhardy',
  'telescopic-baton': 'beatcop',
  'brick-wall': 'stonewall retrofit',
  'bandage-roll': 'crustyseaman',
  'bleeding-wound': 'inordinateexsanguination',
  'heart-beats': 'implacable stayinalive dontdieonme',
  'winchester-rifle': 'rifleman',
  'machine-gun': 'tandemfire',
  'bright-explosion': 'extrapowder',
  coma: 'crewlayabout nonthreatening',
  backpack: 'mule bagitup',
  'death-skull': 'revengesquad',
  'tied-scroll': 'indenturedservitude insurancepolicy healthinsurance',
  bookshelf: 'jengamaster logisticssystems',
  hourglass: 'thewaitinglist',
  'heart-plus': 'anappleaday nobodyimportantdies miracleworker exampleofhealth selfcare',
  'dinosaur-egg': 'thefriendswemade',
  wrench: 'apprenticeship_mechanic quickfixer betterthannew modularrepairs',
  circuitry: 'apprenticeship_engineer',
  'diving-dagger': 'disloyalscum',
  clown: 'enrollintoclowncollege psychoclown',
  'water-gun': 'waterprankster',
  trumpet: 'inspiringtunes chonkyhonks',
  'toy-mallet': 'truepotential',
  'aerial-signal': 'stationengineer',
  plug: 'junctionjunkie gridmaintainer grounded',
  laptop: 'remotemonitor',
  atom: 'funwithfission',
  guitar: 'melodicrespite',
  processor: 'submarineofthings',
  screwdriver: 'aggressiveengineering',
  erlenmeyer: 'samplecollection',
  'gear-hammer': 'heavyhitter',
  'nuclear-bomb': 'nuclearoption',
  fire: 'pyromaniac',
  'battery-pack': 'unlimitedpower',
  'tesla-coil': 'lightningwizard',
  crowbar: 'unstoppablecuriosity',
  reactor: 'cruising buzzing',
  'gas-mask': 'dangerzone',
  gears: 'machinemaniac tinkerer oiledmachinery massproduction',
  'mining-helmet': 'safetyfirst',
  toolbox: 'multifunctional toolmaintenance',
  'boat-propeller': 'engineengineer',
  lungs: 'ballastdenizen',
  'manual-water-pump': 'pumpndump letitdrain',
  'kevlar-vest': 'ironman',
  mining: 'miner',
  cogsplosion: 'residualwaste scrapsavant',
  submarine: 'ironstorm drsubmarine',
  'soldering-iron': 'hullfixer',
  'delivery-drone': 'robotics',
  velociraptor: 'mudraptorwrestler',
  'fire-axe': 'berserker',
  'robot-golem': 'powerarmor',
  pill: 'laresistance',
  drowning: 'nopressure',
  'medical-drip': 'blooddonor',
  dna1: 'geneharvester genesplicer',
  blood: 'bloodybusiness',
  dna2: 'genetampering geneticgenious',
  'medicine-pills': 'vitaminsupplements',
  'plague-doctor-profile': 'plaguedoctor',
  syringe: 'deliverysystem',
  'acid-tube': 'whatastench',
  'poison-bottle': 'macrodosing',
};

const afflictions: Entries = {
  ribcage: 'internaldamage',
  'broken-bone': 'blunttrauma',
  'ragged-wound': 'lacerations',
  'shark-bite': 'bitewounds',
  'bullet-impacts': 'gunshotwound',
  kidneys: 'organdamage',
  'bright-explosion': 'explosiondamage',
  'bleeding-wound': 'bleeding',
  fire: 'burn',
  'acid-tube': 'acidburn',
  lungs: 'oxygenlow',
  blood: 'bloodloss',
  'knocked-out-stars': 'stun',
  drowning: 'pressure',
  'brain-leak': 'concussion psychosis',
  'worm-mouth': 'huskinfection',
  virus: 'spaceherpes nuggetvirus',
  'divided-spiral': 'invertcontrols',
  'beer-bottle': 'drunk',
  'medicine-pills': 'opiatewithdrawal opiateoverdose opiateaddiction',
  syringe: 'chemaddiction chemwithdrawal',
  radioactive: 'radiationsickness jovianradiation',
  'poison-bottle': 'morbusinepoisoning sufforinpoisoning deliriuminepoisoning cyanidepoisoning',
  coma: 'paralysis',
  vomiting: 'nausea',
  eyestalk: 'watchersgaze',
  'death-skull': 'reaperstax',
  parmecia: 'infection',
  'arm-sling': 'amputationtrauma',
};

const byId = (lists: Entries) =>
  new Map(Object.entries(lists).flatMap(([icon, ids]) => ids.split(' ').map((id) => [id, icon as WikiIcon] as const)));
/** Exported for the test only. */
export const chosen = {
  talent: byId(talents),
  affliction: byId(afflictions),
};

/** The garden has a picture of the game: `gardenPicture`. */
export const partIcons: Record<Exclude<Part, 'garden'>, WikiIcon> = {
  jobs: 'team-idea',
  items: 'toolbox',
  afflictions: 'virus',
  creatures: 'fish-monster',
  ruins: 'glowing-artifact',
  submarines: 'submarine',
};

const kindIcons: Record<string, WikiIcon> = {
  medical: 'medical-pack',
  weapon: 'ammo-box',
  equipment: 'toolbox',
  diving: 'diving-helmet',
  material: 'ore',
  electrical: 'circuitry',
  alien: 'glowing-artifact',
  misc: 'cargo-crate',
};

/** Names of colors that every theme of the site and the app has. */
export type WikiTone = 'mint' | 'coral' | 'slate' | 'sky' | 'amber' | 'violet' | 'pink';
const kindTones: Record<string, WikiTone> = {
  medical: 'mint',
  weapon: 'coral',
  equipment: 'sky',
  diving: 'sky',
  material: 'amber',
  electrical: 'violet',
  alien: 'pink',
  misc: 'slate',
};

/**
 * Items, creatures and submarines have the game's own pictures, each kind on a sheet of its own (items.webp and so on,
 * by tools/baro-items.mjs and tools/baro-creatures.mjs). `ratio` is the width of a cell to its height.
 */
const sheetOf = ({ columns, ids }: { columns: number; ids: string[] }, ratio: number) => ({
  columns,
  rows: Math.ceil(ids.length / columns),
  ratio,
  cells: new Map(ids.map((id, index) => [id, index])),
});
export const sheets = {
  item: sheetOf(items, 1),
  creature: sheetOf(creatures, 2),
  submarine: sheetOf(submarines, 2),
};
export type WikiSheet = keyof typeof sheets;
export type WikiCell = { sheet: WikiSheet; column: number; row: number };
const cellOf = (sheet: WikiSheet, id: string): WikiCell | undefined => {
  const { cells, columns } = sheets[sheet];
  const at = cells.get(id);
  return at === undefined ? undefined : { sheet, column: at % columns, row: Math.floor(at / columns) };
};

export type WikiPicture = { icon: WikiIcon; tone: WikiTone; cell?: WikiCell };
export const gardenPicture: WikiPicture = { icon: 'cargo-crate', tone: 'mint', cell: cellOf('item', 'creepingorange') };

/** The picture of one entry and its color; everything has one, also what a later update of the game brings. */
export function pictureOf(wiki: Pick<Wiki, 'item'>, kind: EntryKind, id: string): WikiPicture {
  if (kind === 'submarine') return { icon: partIcons.submarines, tone: 'sky', cell: cellOf('submarine', id) };
  if (kind === 'item') {
    const of = wiki.item(id)?.kind ?? '';
    return { icon: kindIcons[of] ?? 'cargo-crate', tone: kindTones[of] ?? 'slate', cell: cellOf('item', id) };
  }
  if (kind === 'creature') return { icon: partIcons.creatures, tone: 'violet', cell: cellOf('creature', id) };
  const icon = chosen[kind].get(id);
  if (kind === 'talent') return { icon: icon ?? partIcons.jobs, tone: 'amber' };
  return { icon: icon ?? partIcons.afflictions, tone: 'coral' };
}
