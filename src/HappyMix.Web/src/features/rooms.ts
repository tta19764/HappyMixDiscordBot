import type { MapLayout, PhasmoMap } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';

/** What the rooms and the maps are, for the site and the app: each kind of room has its own color, icon and name. */

export type RoomKind = 'sleep' | 'living' | 'bath' | 'work' | 'storage' | 'hall' | 'outside';

/** The color is the end of the site's own class, like "sky" in "text-c-sky". */
export const roomKinds: Record<RoomKind, { icon: IconName; label: TextKey; color: string }> = {
  sleep: { icon: 'bed', label: 'Ph_RoomKind_sleep', color: 'violet' },
  living: { icon: 'cup', label: 'Ph_RoomKind_living', color: 'amber' },
  bath: { icon: 'drop', label: 'Ph_RoomKind_bath', color: 'sky' },
  work: { icon: 'desk', label: 'Ph_RoomKind_work', color: 'pink' },
  storage: { icon: 'crate', label: 'Ph_RoomKind_storage', color: 'coral' },
  hall: { icon: 'corridor', label: 'Ph_RoomKind_hall', color: 'slate' },
  outside: { icon: 'tree', label: 'Ph_RoomKind_outside', color: 'mint' },
};

export const roomKindList = Object.keys(roomKinds) as RoomKind[];

/** The first that fits the name decides, so "Bathroom Hallway" is a hallway and "Office Toilet" a toilet. */
const kindWords: [RegExp, RoomKind][] = [
  [/hallway|corridor|stairwell|foyer|lobby|entrance|(male|female|hospital) wing/i, 'hall'],
  [/storage tent/i, 'storage'],
  [/(food|games) tent/i, 'living'],
  [/\btent\b/i, 'sleep'],
  [/campsite|campfire|garden|courtyard|\bpath\b|pier|balcony|picnic|bench|kids' area/i, 'outside'],
  [/bath|toilet|ensuite|locker room/i, 'bath'],
  [/bed|nursery|dorm|nancy|servants' room|padded|hospital room|restricted room|\bblock\b|(male|female) room/i, 'sleep'],
  [/living|dining|kitchen|cafeteria$|counter|\bbar\b|(tea|day|break|games|hobby|trophy) room|scullery/i, 'living'],
  [/basement$|attic|storage|store$|closet|wardrobe|garage|utility|laundry|linen|boiler|(bake|wash) house/i, 'storage'],
  [/cooler|maintenance|lantern|work room/i, 'storage'],
];
export const kindOf = (room: string): RoomKind => kindWords.find(([words]) => words.test(room))?.[1] ?? 'work';

/** A room that is stairs itself. */
export const isStairwell = (room: string) => /stairwell/i.test(room);

/** The kinds on these floors, in the order of the legend. */
export function kindsIn(rooms: string[]) {
  const there = new Set(rooms.map(kindOf));
  return roomKindList.filter((kind) => there.has(kind));
}

/** What kind of place a map is. */
export const places: Record<string, { icon: IconName; label: TextKey }> = {
  tanglewood: { icon: 'house', label: 'Ph_Place_house' },
  edgefield: { icon: 'house', label: 'Ph_Place_house' },
  ridgeview: { icon: 'house', label: 'Ph_Place_house' },
  willow: { icon: 'house', label: 'Ph_Place_house' },
  grafton: { icon: 'barn', label: 'Ph_Place_farm' },
  bleasdale: { icon: 'barn', label: 'Ph_Place_farm' },
  'nells-diner': { icon: 'cup', label: 'Ph_Place_diner' },
  woodwind: { icon: 'tent', label: 'Ph_Place_camp' },
  'maple-lodge': { icon: 'tent', label: 'Ph_Place_camp' },
  'point-hope': { icon: 'lighthouse', label: 'Ph_Place_lighthouse' },
  prison: { icon: 'bars', label: 'Ph_Place_prison' },
  brownstone: { icon: 'school', label: 'Ph_Place_school' },
  'sunny-meadows': { icon: 'hospital', label: 'Ph_Place_hospital' },
};

export type MapSize = 'small' | 'medium' | 'large';

/** How each size looks: one, two or three bars, and its own color. */
export const sizeLooks: Record<MapSize, { bars: number; color: string; title: TextKey; hint: TextKey }> = {
  small: { bars: 1, color: 'mint', title: 'Ph_SmallMaps', hint: 'Ph_SmallHint' },
  medium: { bars: 2, color: 'amber', title: 'Ph_MediumMaps', hint: 'Ph_MediumHint' },
  large: { bars: 3, color: 'coral', title: 'Ph_LargeMaps', hint: 'Ph_LargeHint' },
};
export const mapSizeList = Object.keys(sizeLooks) as MapSize[];
export const sizeLook = (size: string) => sizeLooks[size as MapSize] ?? sizeLooks.medium;

/** A map to begin with: it is small and opens in the first levels. */
export const isFirst = (map: PhasmoMap) => map.layouts[0]?.size === 'small' && map.unlockLevel <= 2;

/** The maps by the size of the whole of them, smallest first; sizes without a map are left out. */
export const bySize = (maps: PhasmoMap[]) =>
  mapSizeList
    .map((size) => ({ size, maps: maps.filter((map) => map.layouts[0]?.size === size) }))
    .filter((group) => group.maps.length > 0);

/** What a map has, as icons with numbers. */
export const factsOf = (layout: MapLayout): { icon: IconName; label: TextKey; value: number }[] => [
  { icon: 'rooms', label: 'Ph_Rooms', value: layout.roomCount },
  { icon: 'floors', label: 'Ph_Floors', value: layout.floors },
  { icon: 'locker', label: 'Ph_Hiding', value: layout.hiding.length },
];

/** What each part of the pages is for; the first one has no key. */
const tabLooks: Record<string, { color: string; hint: TextKey }> = {
  ghosts: { color: 'violet', hint: 'Ph_GhostsHint' },
  maps: { color: 'amber', hint: 'Ph_MapsHint' },
};
export const tabLook = (key: string | undefined) => tabLooks[key ?? ''] ?? { color: 'mint', hint: 'Ph_FinderHint' };
