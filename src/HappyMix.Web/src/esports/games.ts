export const esportsGames = ['cs2', 'dota-2'] as const;
export type EsportsGame = (typeof esportsGames)[number];
