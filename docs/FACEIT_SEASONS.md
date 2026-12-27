# FACEIT seasons

The Counter-Strike 2 stats can be split by season. All numbers there come from FACEIT, so the seasons are FACEIT's.

## Add a season

Add one line to `All` in [FaceitSeasons.cs](../src/HappyMix.Application/Stats/FaceitSeasons.cs):

```csharp
new(11, Utc(2027, 4, 21, 12), null)
```

(The date is only an example.) Times are in UTC. Leave the end `null` until FACEIT names it, and fill in the end of the
season before. A season opens by itself when its time comes, so the line can be added weeks ahead. Nothing else has to
change: the site and the app get the list from the server.

FACEIT announces dates in its [news](https://www.faceit.com/en/news) and on [X](https://x.com/FACEITcs).

## Dates and where they are from

| Season | From | To | Sources |
| --- | --- | --- | --- |
| 1 | 28 Sep 2023 (day only) | not confirmed; the last days of January 2024 | [start](https://twitter.com/FACEITcs/status/1707433003411034524), [final days](https://twitter.com/FACEITcs/status/1750933075196891450) |
| 2 | 16 Feb 2024 14:00 | 30 Jun 2024 21:59 | [blog](https://blog.faceit.com/faceit-season-2-kicks-off-tomorrow-the-top-elo-players-now-split-100-000-in-prizes-and-direct-106e935ebde2) |
| 3 | 4 Jul 2024 (day only) | 10 Nov 2024 23:59 | [support](https://support.faceit.com/hc/en-us/articles/12640600775836) |
| 4 | 26 Nov 2024 (day only) | not confirmed; probably 30 Mar 2025 | [start](https://x.com/FACEITcs/status/1861401796553396362), [patch notes](https://www.faceit.com/en/news/march-2025-patchnotes) |
| 5 | 8 Apr 2025 (day only) | 20 Jul 2025 (day only) | [launch](https://www.faceit.com/en/news/Season5Launch) |
| 6 | 22 Jul 2025 13:00 | 16 Nov 2025 18:00 | [launch](https://www.faceit.com/en/news/Season6Launch), [end](https://x.com/FACEITcs/status/1987942338484658492) |
| 7 | 19 Nov 2025 17:00 | 21 Apr 2026 10:59 | [start](https://x.com/FACEITcs/status/1990435815051104658), [end](https://x.com/FACEITcs/status/2027806058387783715) |
| 8 | 22 Apr 2026 11:00 | 4 Aug 2026 10:59 | [start](https://x.com/FACEITcs/status/2046891882257477644), [end](https://x.com/FACEITcs/status/2074176438391980258) |
| 9 | 5 Aug 2026 (day only) | 8 Dec 2026 16:00 | [season 10 questions](https://support.faceit.com/hc/en-us/articles/31384244731676-Season-10-Soft-Elo-Reset-FAQ) |
| 10 | 9 Dec 2026 12:00 | not announced | the same |

Several of these pages don't open for programs, so they were read through a search engine's text on 27 Dec 2026.
A season without a confirmed end counts until the next one starts. Matches between two seasons belong to neither.

## What is saved

- FACEIT's API has no numbers by season. The bot reads matches from
  [`/players/{id}/games/cs2/stats`](https://open.faceit.com/data/v4/docs/swagger.json) and adds them up itself. One call gives a hundred matches with K/D and damage.
- The job `read-faceit-matches` makes at most 20 calls every ten minutes: new matches first, then older ones back to
  season 1. No page is read twice. A page that shows a season never waits for it and says when matches are still missing.
- Only people who share their stats are read. Their matches are deleted when they stop sharing, or hide or
  unlink the account.
- FACEIT gives only today's Elo. Older Elo is known for the days on which the bot saved it (up to 400).
- Damage per round (ADR) is there for matches since June 2024.

## Premier

Valve's Premier has seasons of its own, and there is no public API for Premier matches, so they can't be shown. For
reference: season 1 from 27 Sep 2023, 2 from 28 Jan 2025, 3 from 15 Jul 2025, 4 from 21 Jan 2026, 5 from 8 Jul 2026,
planned to end on 11 Jan 2027.
