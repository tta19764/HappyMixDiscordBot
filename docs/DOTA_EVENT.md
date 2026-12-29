# The Dota 2 event guide

The tab "Event guide" of Dota 2, on the site and in the app. It needs no server: everything is in
`src/HappyMix.Web/src/features/dota-event/`, which the app uses too.

| File | What it holds |
| --- | --- |
| `when.ts` | the dates; decides whether the tab shows |
| `facts.json` | names, prices, stages, bosses, builds, upgrades, souvenirs and pairs; written by `node tools/dota-event.mjs`, never by hand |
| `words.json` | our own sentences in English, Ukrainian and Russian; written by hand |
| `souvenirWords.json` | our sentences about souvenirs; the tool puts numbers and skill names in and writes them to `facts.json` |
| `event.ts` | the parts of the page, search, the remembered run |
| `advice.ts` | "My hero": the build with the souvenirs one has, and what to look for next, without what is bought or already covered |
| `assembly.ts` | the page "Items" and the window of an item: what it gives, what it is built of, what it goes into, who buys it |
| `upgrades.ts` | the best bonuses for a number of points |
| `picks.ts` | whom to take to the chosen teammates: the average of how often each pair won, few runs count for less |
| `*.tsx` | the page of the site; the app's is in `src/HappyMix.Mobile/src/features/dota-event/` |

## Keep it true

- **Still running?** Set `checked` in `when.ts` to today. Without a last day (`ends: null`) the page says "Maybe over"
  45 days after `checked`, and the tab goes after 120 days.
- **Valve named the last day?** Set `ends`. The page counts the days, then says it is over; the tab goes 14 days later.
- **New patch?** The souvenirs' count is of one day: `tools/dota-event-souvenirs.py` tells how to make it again; it needs
  1.8 GB of runs, which stay out of the repository. The items and augments of the builds come from it, the rest is read
  anew. Run `node tools/dota-event.mjs`, then `npm run format` in `src/HappyMix.Web`, then `npm test` there: the
  test names every arena, item and upgrade that has no words yet. The tool stops at a souvenir without words.
- **New item?** All items the event's shop sells come from the game's files. Their numbers are said with the templates
  in `gives` of `words.json`; what an item does besides numbers is a sentence of ours in `items` there.

## How "My hero" advises

We know what winners had, also with each souvenir, but not what made them win. So the page says "46% of winners with
Training Scope, usually 16%" and never that an item wins more. The order is that of the build; an item that a bought one goes into comes first and costs only the rest. A second dear pair of boots, a part of something
bought, a seventh item, and help with a trouble that a bought item already covers are left out. The page knows only what
people mark, and never works out their Cogs.

**Souvenirs.** `tools/dota-event-souvenirs.json` holds the count over all runs that were won (315,560 winners on
2026-12-27): how many winners with a hero had each item and augment, and how many had it with each souvenir, only where
chance hardly explains the difference and at least 100 winners had the souvenir. `dota-event.mjs` puts into
`facts.json` what the build can need: the usual six items (`items`), those that souvenirs can bring (`more`), the
augments, and the changes (`with`). `buildWith` in `advice.ts` adds up the changes: with odds(p) = ln(p / (1 - p)), a
thing has odds(usual) plus odds(with it) - odds(usual) for every souvenir one has. The likeliest six items, one pair of
boots among them, are the build. On runs the count had not seen this names 2.57 of 6 items right instead of 2.50, and
4.51 of 8 augments instead of 4.31. With one souvenir the number shown is the counted one; with several it says "about".
"Usually" is over all winners with the hero, those with the souvenir too. Augments that improve a souvenir itself come
from all its owners. Augments that no skill or souvenir has as its own, such as the eldritch ones, are not shown.

**Bonuses.** People type how many points they have, spent ones too: the game's own text says "Reset points at any time to
re-spec". The layout is the one that shares the most points with the layouts of the hero's players on that difficulty: a
step is worth its price times the share of players who have it, and an exact search takes the best first steps of every
way for that number. No step that could still be bought is left out. The feed does not count the last step of most ways
(two of Attack): these are `null` in `facts.json`, come last, and the page says so. A dearer step can push out a cheap
one when a point is added; "N more points add" names the nearest number that only adds. The feed does not tell how many
points its players had, so the page claims no more than "what most of them have".

## The next event

1. Set the dates in `when.ts`, and give `runKept` in `event.ts` another name, so everyone starts with an empty run.
2. Replace the names, the steps, the rewards and the arenas in `words.json`, and the links and the picture in `event.ts`.
   The event's own name is on its page on dota2.com in each language. The tool takes the other names from the game itself.
3. In `souvenirWords.json`, `<Counter Helix>` becomes the skill's name in the reader's language, and `{duration}` a value
   of the souvenir from the game's files.
4. A part of the page that goes away: name the one it went into in `moved` of `event.ts`, or kept runs start at the first.
5. The same kind of event (stages, bosses, a shop): point `tools/dota-event.mjs` at its files and run it.
   Another kind: write a new `facts.json` with the same fields, or change the page.
6. The first run of the page is `firstRun` in `event.ts`; its hero must exist.
7. Some labels name this event's own things, such as Cogs and Cogliacci: look through `App_De_*` in the bot's `App.*.resx`,
   then run `npm run texts`.
8. `event.test.ts` and `e2e/dota-event.spec.ts` name a few heroes, stages and prices of this event: put the new ones in.
9. Between events nothing has to be removed: the tab is gone by itself.

## Sources

- Builds, what winners had with each souvenir, pairs of heroes, the order of upgrades and win rates:
  [madonchik123/dc-build-brain](https://github.com/madonchik123/dc-build-brain). Its owner allows any use if the project
  is named, so the page must keep the link.
- Names, prices, stages, upgrades and souvenirs: the game's files in
  [GameTracking-Dota2](https://github.com/SteamDatabase/GameTracking-Dota2). Names in Ukrainian and Russian: the copy in
  [muk-as/DOTA2_CLIENT](https://github.com/muk-as/DOTA2_CLIENT).
- Pictures load from Valve's own site; what has none there shows its first letter. That site has no souvenirs, so their
  pictures (Valve's art) load from [highestop/dota2-midway-of-madness](https://github.com/highestop/dota2-midway-of-madness)
  through jsDelivr, at the commit the tool found. Nothing of it is kept in this repository.
