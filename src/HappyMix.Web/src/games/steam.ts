/** How signing in with Steam went, as the server says it in the address. */
export const steamOutcomes = {
  linked: 'Mg_LinkedDone',
  failed: 'Mg_SteamFailed',
  taken: 'Mg_SteamTaken',
  full: 'Mg_SteamFull',
} as const;
export type SteamOutcome = keyof typeof steamOutcomes;
