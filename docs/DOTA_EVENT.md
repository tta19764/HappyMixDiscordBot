# The Dota 2 event guide

The tab "Event guide" of Dota 2, on the site and in the app. It needs no server: everything is in
`src/HappyMix.Web/src/features/dota-event/`, which the app uses too.

| File | What it holds |
| --- | --- |
| `when.ts` | the dates; decides whether the tab shows |
| `facts.json` | names, prices, stages, bosses and builds; written by `node tools/dota-event.mjs`, never by hand |
| `words.json` | our own sentences in English, Ukrainian and Russian; written by hand |
| `event.ts` | the rules: prices of a build, search, the remembered run |
| `*.tsx` | the page of the site; the app's is in `src/HappyMix.Mobile/src/features/dota-event/` |

## Keep it true

- **Still running?** Set `checked` in `when.ts` to today. Without a last day (`ends: null`) the page says "Maybe over"
  45 days after `checked`, and the tab goes after 120 days.
- **Valve named the last day?** Set `ends`. The page counts the days, then says it is over; the tab goes 14 days later.
- **New patch?** Run `node tools/dota-event.mjs`, then `npm run format` in `src/HappyMix.Web`, then `npm test` there: the
  test names every arena, item and level that has no words yet.

## The next event

1. Set the dates in `when.ts`, and give `runKept` in `event.ts` another name, so everyone starts with an empty run.
2. Replace the names, the steps, the rewards and the arenas in `words.json`, and the links and the picture in `event.ts`.
   Take names from the event's page on dota2.com in each language; what the game shows only in English stays so.
3. The same kind of event (stages, bosses, a shop): point `tools/dota-event.mjs` at its files and run it.
   Another kind: write a new `facts.json` with the same fields, or change the page.
4. The first run of the page is `firstRun` in `event.ts`; its hero must exist.
5. Some labels name this event's own things, such as Cogs and Cogliacci: look through `App_De_*` in the bot's `App.*.resx`,
   then run `npm run texts`.
6. `event.test.ts` and `e2e/dota-event.spec.ts` name a few heroes, stages and prices of this event: put the new ones in.
7. Between events nothing has to be removed: the tab is gone by itself.

## Sources

The builds come from [madonchik123/dc-build-brain](https://github.com/madonchik123/dc-build-brain). Its owner allows any use
if the project is named, so the page must keep the link. Names, prices and stages come from the game's files in
[GameTracking-Dota2](https://github.com/SteamDatabase/GameTracking-Dota2). Pictures load from Valve's own site; one item
without a picture there shows its first letter.
