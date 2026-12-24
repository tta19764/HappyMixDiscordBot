/** The middle of a date (2026-12-24), so that showing it in any time zone keeps the date. */
export const noon = (date: string) => new Date(`${date}T12:00:00Z`);
export const addDays = (date: string, days: number) =>
  new Date(noon(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** Monday first, as everywhere on the site. */
export const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
