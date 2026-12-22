const usual = [0, 1, 3, 7, 14, 30];

/** The usual times and one's own, soonest first. */
export const alertTimes = (chosen: number[]) => [...new Set([...usual, ...chosen])].toSorted((a, b) => a - b);

/** Days in a month. Without a year February has 29. */
export const daysIn = (month: number, year = 2024) => new Date(Date.UTC(year, month, 0)).getUTCDate();
