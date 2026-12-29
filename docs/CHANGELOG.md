# HappyMix release history

Every release, newest first, with the technical details behind it (pages, commands, settings, migrations). The
member-facing patch notes posted in Discord are in `src/HappyMix.Bot/Releases/v*.json` (English, Ukrainian and
Russian). Some patch versions only fixed a release and have no section here.

## v0.4.10 All items of the Dota 2 event, and gardening in Barotrauma

- The guide of the Dota 2 event has a part "Items": all 176 with their prices, a search, and a choice of antiques, built items or parts. The window of an item says what it gives, what it is built of and what it goes into, each a way to the next window and back; it also opens from "My hero" (`assembly.ts`).
- "My hero" now also knows that a part of a part of something bought is covered.
- The Barotrauma wiki has a part "Gardening": choose the water, the light and the box, and see what grows there and why the rest does not. Each of the 15 plants shows its limits, the time to the first fruit, fruit per hour and how long water and fertilizer last; the same is in the plant's own window. Four short guides go with it.
- The numbers are worked out by `tools/baro-wiki.mjs` from the game's files (`plants` in `wiki.json`); nobody timed them in the game. Three grown items were added to the wiki.
- No migrations, no new settings. The app was tried on an emulator, not on a real phone.

## v0.4.9 The build follows the souvenirs in the Dota 2 event guide

- "My hero" changes items and augments with the chosen souvenirs, for each difficulty by its own numbers, and says why ("46% of winners with Training Scope, usually 16%"). Augments of the souvenirs themselves are in the list. Each chosen souvenir says what winners with it have more or less often, or that the build stays the usual one.
- The numbers are counted from 315,560 winners by `tools/dota-event-souvenirs.py`; its result, `tools/dota-event-souvenirs.json`, is read by `tools/dota-event.mjs`. On winners the count had not seen, it names 2.57 of 6 items right instead of 2.50, and 4.51 of 8 augments instead of 4.31. It tells what winners had, not what made them win.
- Upgrades are now one field for the number of bonus points and the best bonuses for the hero under it: the layout nearest to what most players of the hero have. Steps are no longer ticked one by one; ticked ones of a saved run become their sum.
- No migrations, no new settings. The app was not tried on a real phone.

## v0.4.8 One page for your hero in the Dota 2 event guide, and FACEIT without a rank

- The guide of the Dota 2 event has one part "My hero" instead of Cogs, Builds and the calculator, on the site and in the app. Marking what one has changes which items, souvenirs, skills, augments and upgrades it says to look for next (`advice.ts`): an item that a bought one goes into comes first with the rest of its price, and no second big boots or seventh item. The data doesn't show how items win together, so the order is that of the build.
- Heroes, souvenirs and items are chosen from lists with pictures and a search. Points have an icon. Hero level, stats and the count of grown souvenirs are gone, and nothing asks for Cogs. Tips about Cogs are under "How to play", and own heroes under "Team". Runs saved in the old parts open "My hero".
- FACEIT says 0 Elo and level 0 while someone has no rank yet. It is now "No rank yet" and no longer counts in averages, groups, profiles and posts; saved days with 0 are left out.
- The Elo list on the Faceit page shows games, wins, K/D and ADR for all time too, not only for a season.
- No migrations, no new settings. The app was not tried on a real phone.

## v0.4.7 Counter-Strike 2 stats by season, a fuller Dota 2 event guide and advice in the Barotrauma wiki

- The Counter-Strike 2 page, one's own stats and the stats of groups have a choice of FACEIT season, kept in the address, with the change since the season before. This season opens by itself once it has 10 saved matches. The dates are in `FaceitSeasons.cs`; `docs/FACEIT_SEASONS.md` says where they are from and how to add one. Premier has other seasons and Valve gives out no matches of it, so it isn't included.
- The job `read-faceit-matches` reads older FACEIT matches little by little, at most 20 calls every 10 minutes, and none twice. It was never run against FACEIT itself before the release. Saved matches go when someone stops sharing, or hides or unlinks the account. FACEIT gives only today's Elo, so older seasons have none.
- The guide of the Dota 2 event has a team picker, a planner for Cogs, 184 souvenirs and a hero calculator; builds have skills, augments and first souvenirs, and stages, arenas and enemies the game's Ukrainian and Russian names. Pictures of souvenirs load from a fan project on GitHub; without them a letter shows.
- The Barotrauma wiki has advice and the game's own pictures for all 53 creatures and 24 submarines, says where to get each item, and has the guide "Alien ruins". `tools/baro-creatures.mjs` puts creatures together from their parts, so some poses are a guess. Some of the advice is our own reading of the game's files.
- The app plays TikToks with lineups itself (`react-native-webview`): a press on a lineup goes to its moment, and "Set times" works there too. What the player is told is in `player.ts`, which the site and the app share.
- Migration `20270122000100_AddFaceitMatches`. No new settings. The app's player was tried on an Android emulator, the rest of the app only in a browser.

## v0.4.6 A guide of the Dota 2 event and times of lineups in a video

- Dota 2 has the tab "Event guide" for Dark Carnival: Cosmic Chaos, on the site and in the app: how to win, levels and rewards, 15 stages with their arenas and enemies, and item builds of 31 heroes with order, reasons, prices, swaps and partners. The run is kept in the browser or on the phone. It needs no server; `docs/DOTA_EVENT.md` says how to renew it and where the data comes from.
- Valve named no last day of the event, so the page says "Maybe over" 45 days after the last check, and the tab goes after 120 days (`when.ts`).
- A lineup knows the second of its video it starts at (`startsAt`). Watching one on the site starts TikTok's player there, and pressing another in the list of the video goes to it. "Set times" marks them while the video plays; the time can be written in the lineup's panel too, on the site and in the app. `/utility find` shows it.
- Instagram's player can't go to a moment, and the app opens videos outside of it: there the times are only shown.
- `PUT …/lineups/{id}` without `startsAt` keeps the time, so the Android app of v0.4.5 doesn't take it away; null does.
- Migration `20270121000100_AddLineupStarts`. No new settings. The app was not tried on a real phone.

## v0.4.5 Pictures of items in the Barotrauma wiki and names of map positions

- All 576 items of the Barotrauma wiki show the game's own pictures, with the developers' permission, on the site and in the app. They are one sheet (`items.webp`, 742 KB) that loads only with the wiki; `tools/baro-items.mjs` cuts it from an installed game, after `tools/baro-wiki.mjs`. Talents, illnesses, creatures and submarines keep the icons from game-icons.net. `CREDITS.md` says whose the pictures are.
- "Rename" by the chosen place of a CS2 map changes its English, Ukrainian and Russian names without switching editing on, on the site and in the app. Every member can do it, as before under Edit positions; lineups follow the new name.
- A ready position that got another English name keeps its part of the map (its color) and isn't listed under hidden positions.
- The app shows its version as 0.4.5; the pictures and the renaming in it were not tried on a real phone.
- No migrations, no new settings.

## v0.4.4 Several lineups in one CS2 video

- A lineup video (`UtilityClips`) holds any number of lineups (`UtilityLineups`), each with its own map, side, grenade, landing and throwing spot. `GET …/games/cs2/lineups` still gives one row per lineup, now with `videoId`, so the Android app of v0.4.3 keeps working. `POST` takes `with`, a lineup whose video gets another one; the same link does it too, also in `/utility add`. The same lineup isn't saved twice.
- Site and app: "Save and add another" in the panel, "Add another from this video" in the menu of a lineup, and how many lineups the video has. The video's window on the site lists them.
- Whoever added a lineup can change it, besides who added the video and administrators. The last lineup takes the video with it, so only who added the video and administrators remove that one.
- Administrators see the positions their server hid under Edit positions and can show them again; before, only typing the English name as a new position did it.
- Migration `20270120000100_AddUtilityLineups` moves the lineup each video had; a video without one still waits to be sorted. No new settings.
- The app shows its version as 0.4.4; it was not tried on a real phone, and `/utility add` with a known link not in Discord itself.

## v0.4.3 CS2 positions put right and Looks in the app

- Positions of all ten maps (`Cs2/maps.json`) were compared with the game's own zones and with lists of positions. Mirage's T Ramp was named "Palace Alley"; Car and Sandbags (Inferno) and Upper B and Lower B (Train) were swapped; Control and Radio (Nuke), Elbow (Ancient), Goose, A Cross and A Ramp (Dust II), Cubby (Cache), Truck and Short (Overpass) and others stood in a wrong place. Every position has a shape now, and missing common ones were added. `MapGuideTests` presses points of the maps and expects the right name.
- Lineups keep the English name of their position. Mini (Nuke), Green Train and Ladder Room (Train) lead to their new names; one saved on a position whose name moved shows at the new place until its position is chosen again.
- Ukrainian and Russian names follow lists of positions in these languages; Ukrainian ones have no number words. Some names have no source and are our own, most of them on Vertigo.
- Changing the language asks the server again for everything that is shown, on the site and in the app; before, only notices were. Positions, evidence and others stayed in the old language until the page was loaded again.
- Looks are a tab of Coins in the Android app, as on the site; their old address still opens them.
- Tests: the calendar test finds its day by date, so it passes between midnight and 2:00 in Kyiv too.
- The app shows its version as 0.4.3; the Looks tab and the change of language in it were not tried on a real phone.
- No migrations, no new settings.

## v0.4.2 Anime in your language, releases in the calendar and the order of roles

- "Download for Android" stands under the last release note when `Dashboard:PublicUrl` is https and the file is there. `/download/android` gives it to signed-in people who share a server with the bot. A tag builds the APK first (`android.yml` is called by `ci-cd.yml`), and the deployment puts it into the data volume as `android/happymix.apk`; it isn't in the public image or in backups. A tag without the app's own signing key fails.
- Anime titles: `IAnimeNames` (`AnimeNameBook`) asks Hikka for Ukrainian titles and Shikimori for Russian ones, by MyAnimeList number, many at once. They are kept in the media cache for 30 days; a missing one is asked for again after a day, and a site that fails is left alone for 10 minutes. No key is needed. Shikimori asks applications to register with it; the bot isn't registered.
- Genres are translated in the pages' own texts; a genre AniList adds later shows in English. Chinese, Taiwanese and Korean titles (`countryOfOrigin`) are hidden until the switch is on, kept in the browser or phone, except those on one's lists.
- Releases in the calendar (`calendar/releases`): one's own list and those of one's groups, never anybody else's, also not for moderators. The job `renew-release-dates` (every 3 hours) keeps dates from TVmaze, AniList and, with `Media:TmdbApiKey`, TMDB in the media cache. A title without a known date is missing, and one with only a day has no time.
- Order of roles (`roles/order`): everybody with a right that depends on the order is compared with every member and role before and after; any difference refuses the order and names the roles. With an incomplete member list only roles below every role with such rights move. All moves are one request; an order made from an old list is refused.
- Fixed: a role made for one person (or moved under the administrators) pushed the roles below it down until some shared a place, and Discord sorts those by age, so their order changed. Now the others keep their order.
- Barotrauma wiki icons: 226 from game-icons.net (CC BY 3.0), built by `tools/baro-icons.mjs`; authors are named on the page and in `features/barotrauma/CREDITS.md`. New entries get the icon of their kind.
- Tests close only their own database; closing all of them sometimes broke a test that ran beside.
- The Android app has all of it and shows its version as 0.4.2. It was tried on an Android emulator, not on a real phone. The order of roles was not tried on a real Discord server, film dates not with a real TMDB key, and the build of the APK in a release first runs with this one.
- No migrations, no new settings.

## v0.4.1 Barotrauma, Battlegrounds, anime, CS2 maps and profiles to share

- Barotrauma crew (`/games/barotrauma`, `/barotrauma crew`): one main job and up to two to stand in for. With roles switched on, the bot makes or takes a server role per job and keeps it in step. The job pictures (`crew-*.webp`) are drawn by `tools/crew-pictures.mjs`; the game's license doesn't allow using its art.
- Barotrauma mods: `IWorkshop` reads Steam without a key and keeps mods for 6 hours and collections for 10 minutes; old data stays when Steam is silent. `Steam:ApiKey`, if set, adds authors and "needs another mod". The list downloads as the game's own `ModLists` file; `config_player.xml` is read on the user's device and only mod numbers are sent.
- Barotrauma wiki: facts come from an installed game through `tools/baro-wiki.mjs`, which must be run again by hand after an update of the game. Our Ukrainian names and texts are in `Barotrauma/wiki.words.json`. The whole wiki is one answer (`barotrauma/wiki`), and the site and the app search in it themselves.
- Hearthstone Battlegrounds: the job `read-battlegrounds` reads the card pool and the last 10 patches from HearthstoneJSON every 60 minutes (30 to 360). The bot keeps its own copies of card pictures in `<database name>-battlegrounds` next to the database, 300 MB at most, safe to delete.
- Our Ukrainian of the cards is in `Hearthstone/battlegrounds.uk.json`. A text is found by its English one with numbers left out, so a patch that changes only numbers stays translated; new texts show in English with "Not translated yet" until a line is added. A test checks numbers and terms. A new season may need a line in `HearthstoneJson.Seasons`.
- Anime page (`/anime`): lists from AniList are kept in memory and in the media cache (seasons 6 hours, airing 2 hours); the daily job `refresh-anime` (12 to 48 hours) renews the announced ones. Older data stays, with a note, when AniList doesn't answer. Watchlist titles over 120 letters are shortened instead of refused.
- CS2 maps (`/games/cs2/positions`): `Cs2/maps.json` has ten maps (the seven of Premier and FACEIT, Train, Overpass, Vertigo) with 308 positions in English, Ukrainian and Russian, their shapes and the part of the map. A few positions have a name but no shape yet.
- The tab opens as a view to look at: parts of the map, names on and off, a search, and a card of the chosen place with a link to its lineups (`?map=…&spot=…`). Changing positions is behind the switch "Edit positions".
- Zoom: wheel to the pointer, two fingers, double press, dragging, buttons, and a small overview. The rules are in `features/lineups/view.ts`, which the site and the app share; names show where they fit at that zoom.
- Uploaded map pictures are gone, with their endpoints. Migration `RemoveUtilityMapImages` drops `UtilityMapImages` and clears shapes, because they were drawn on those pictures. Names and lineups stay.
- The last FACEIT results count only as many matches as someone played; one match was shown as five losses.
- Profile backgrounds: `MemberCardChoices` has `Layout` and `Wide` (`MemberCardLayout`: `Rest`, `Top`, `Under`, `Height`, `Dark`). Without `Wide` the profile page follows the mini profile. Cards saved before keep `Full` and `Place`; new choices fill these two for older Android apps. Rules shared with the app: `people/layout.ts`. "Place it for me" is only on the site: the app can't read a picture's colors without a new package.
- Shared profiles: `/p/{token}` is served without sign-in from the site's second page `guest.html`, with `og:` tags for previews. `api/v1/shared/{token}` and its `/picture` are the only API addresses that answer signed-out people; a test keeps it that way. One link per member and server (migration `AddProfileShares`); it stops working when it is turned off or its owner leaves. What someone does right now, groups, birthday and accounts are never in it.
- "Share" and `/profile` (61 slash commands now, with `/barotrauma`) post the profile in Discord. Ranks are uploaded as the bot's application emojis the first time (`Resources/Ranks`, drawn by `tools/rank-icons.mjs`). Backgrounds over 9.9 MB are left out of the post, and its button needs `Dashboard:PublicUrl` with https.
- Looks are built from baked pictures listed in `looks/frames.ts` and `looks/effects.ts`, which the site and the app share. Free CC0 art and our own; `looks/pictures/CREDITS.md` and the Looks page name the artists. Looks off the screen stop, and so does everything with reduced motion. 39 looks are new: 11 frames, 10 card effects, 6 nameplates, 8 badges and 4 name styles; the first pixel fire is back beside the newer one, now Blaze.
- Real pictures: which one stands for a word is in `components/pictured.ts`, shared by the site and the app. Map badges in a vote show only when two or more options are maps. Sources are in `src/HappyMix.Web/src/assets/games/README.md`: CS2 badges from the game's files, lanes from CommunityDragon, services from Simple Icons; all are in the repository. Riot's and League's own logos stay text, and the app shows Riot's notice on Members and profiles.
- The weekly PandaScore feed dropped the teams' `image_url`; it keeps it now, and the league's too. API answers only got new fields: `leagueImageUrl`, `gameImageUrl`, and `imageUrl` of an episode, a game being played and a vote's option on Home.
- Phasmophobia: kinds of rooms have colors, icons and names (`features/rooms.ts`), plans show simple furniture (`features/furniture.ts`), stairs have walls, steps and an arrow, a thick wall shows what is indoors, maps are grouped by size, and the finder has numbered steps. Middle floors show plain stairs: the data doesn't say which go up.
- The Dota 2 Posting page opens when the meta is posted once a week; the list of days made a Sunday that doesn't exist. A page that breaks says so, shows the error and keeps the menu.
- Smaller fixes: hours on Home from 10 are whole numbers, Dust II has one name, roles of Dota 2 and League of Legends have names in every language, game cards have no gaps on a phone, the leaderboard's help no longer promises a month.
- The Android app has all of it and shows its version as 0.4.1. It was tried on an Android emulator, not on a real phone. Shared profiles and posts with the new pictures were not sent in a real Discord server, and real team logos were not seen on the live site. Job roles and `/barotrauma` were not tried on a real server, the mod list was not loaded in the game, and no player has read through our Ukrainian of the cards and the wiki.
- Four migrations (`RemoveUtilityMapImages`, `AddProfileShares`, `AddCrew`, `AddMods`), no new settings.

## v0.3.11 Faceit for CS2 and Phasmophobia maps with plans

- CS2 has a Faceit tab (`/games/cs2/faceit`) with members who share their stats and have a FACEIT card. Rules are in `Stats/Faceit.cs`.
- Maps for a team: `GET /api/v1/servers/{id}/games/cs2/faceit/maps?members=` for up to 5 members. Every map gets an expected win rate from each member's own games on it, pulled towards their overall rate when there are few. The two best are marked to pick and the two worst to ban. `POST …/faceit/maps/posts` posts it in a channel where both the member and the bot may write.
- The map pool starts as Ancient, Anubis, Cache, Dust II, Inferno, Mirage and Nuke. A checked match that isn't over teaches the bot a new pool, unless its vote is mostly other maps.
- Elo is kept once a day for 180 days in the saved CS2 card. FACEIT documents no way to read older Elo, so graphs start with this release.
- Opponents: `POST …/faceit/room` takes a link to a FACEIT match and gives both teams' levels, Elo and maps; 10 checks in 10 minutes per member, players are kept for 30 minutes. Not confirmed: whether FACEIT's Data API gives a match while its maps are being voted.
- The app shows prices of places as the site does; it always showed four dollar signs.
- Every map has a page (`/games/phasmophobia/maps?map=…&part=…`; the list is searched by name or room and filtered by size): plans of all floors with the fuse box, exits, hiding spots and cursed possessions to switch on and off, rooms that are never the ghost's, facts of a pressed room, open hiding spots and doors by difficulty, and tips. Restricted versions are layouts of the same map with their own open rooms, exits and spots.
- The plans are our own drawings: grids of letters in `maps.en.json`, turned into outlines by `features/plan.ts`, which the site and the app share. Rooms and their neighbours follow the wiki; sizes are rough, and a mark shows the room, not the exact spot. Tests check that every room is in one piece and that every spot is in a room of its floor.
- Map pictures no longer come from the wiki's image server. It asks browsers to prove they aren't bots, which a picture on another page can't do, so 185 of 239 didn't load. The wiki's plans and photos are its authors' work, so they are linked and not copied.
- `GET /api/v1/games/phasmophobia/maps` has the full data. `GET …/phasmophobia` keeps the old map fields, without pictures, for Android apps installed before v0.3.11.
- Data is checked against game v0.21.1.0 (17 December 2026) for all 30 ghosts and 13 maps with their restricted versions. Insanity has the same hiding spots as Nightmare; it was 0 before. Not confirmed: Ridgeview's fuse box places (from a plan of v0.15) and the side of Willow's basement fuse box.
- The evidence finder has 20 sightings (`Sightings.All`), each with the ghosts it rules out; The Mimic is never ruled out by one. Marks stay while the reader looks at ghosts and maps. On a phone the number of possible ghosts stays in view.
- Ghosts are filtered by evidence, and cards are shorter with the hunt sanity and speed.
- No migrations and no new settings.

## v0.3.10 hero combos in Discord and names on the map

- Members post hero combos in Discord: the first 3, 5 or 10 of the list as it is filtered, or one with every hero's and pair's own numbers (`POST /api/v1/servers/{id}/games/dota2/combos/posts`). Channels are those where both the member and the bot may write, the same as for clips; one post in 15 seconds per member. The message has the heroes' pictures, icons and positions, win rate, games, lane result, who shared it and a link to the page. It ends before Discord's 4,000 characters.
- Combos are also sorted by win rate (pairs) and by games (`sort=winRate`, `sort=games`).
- Dota 2's own role icons stand for positions and lanes on the site and in the app (`assets/roles`), and as the bot's emojis `d2p1` to `d2p5` in posts. `tools/position-icons.mjs` makes both from the game's files.
- Places keep the Google Maps link they were added by and open it (`link`; only Google Maps addresses are kept). Older places open the point until their link is pasted once. Choosing another spot drops the link.
- Places have 41 types in 8 groups; a group can be chosen in the filter. Prices are 1 to 4 and shown as $ to $$$$.
- The map shows each place's name and type under its mark where there is room for it.
- Hero combos ask for 1,000 games of every pair. When fewer than 10 combos have that many (high ranks, chosen heroes), they ask for 500, 250 and then 100. "At least this many games together" sets the number (`games=`), and the answer says which one was used (`leastGames`).
- Lane results need 200 shared lanes instead of 50. They say whether the lane is usually won, even or usually lost (5 percent points apart), with all three parts, and the explanation has a paragraph about them.
- The browser test that moves a profile picture waits until the picture has loaded. It had stopped the first release run of v0.3.9.
- Migration `AddPlaceLinks`: `Places.Link`. No new settings.

## v0.3.9 backgrounds of members, winning combos and places from Google Maps

- The bar at the bottom of a phone, on the site and in the app, has Home, Games, Esports, Groups, Profile and More. Each member puts four pages of the menu in it under More → Bottom bar (`GET/PUT /api/v1/servers/{id}/bar`, one choice for both); the other pages are under More. Events, votes and free hours moved there by default.
- The members page, on the site and in the app, shows each member's mini profile background: a picture, a GIF, their Discord banner, one of the server's backgrounds or their colors, on top or behind the whole card as they chose. `GET /api/v1/servers/{id}/members` has the fields for it (`color`, `color2`, `full`, `place`, `pictureAt`, `banner`, `scene`).
- Hero combos list only those that win at least 50% of their games; a checkbox shows the others too (`losing=true`). Lane results are rounded to whole percents.
- Adding a place has "Look in Google Maps", which opens Google's own search for the typed words; it is free and needs no key. The link from Share, or the page's address, gives the name and the exact spot. A house that OpenStreetMap knows twice is listed once.
- Google's Places API isn't used: it has a free amount and a daily limit can be set, but its terms forbid showing its places on another map than Google's and keeping their names and addresses.
- In the app, frames, plates and moving names move wherever they are shown, while they are on the screen and the phone doesn't ask for less motion. One timer for all of them checks what can be seen.
- Every page has a small moving drawing (`shell/scenes.ts`, plain data that the site and the app both draw). It shows while the page or its first part loads, after 0.25–0.3 s, and beside the text of an empty page, where it plays four times. With less motion asked for it stands still. A page that opens slides in a little; in the app the pages of the bottom bar come from the side of their button.
- The bot keeps its database connections open (`Pooling`). It opened the file for every question, and a page asks dozens: the members page took 190 ms on the sample server and takes about 25.
- New episodes for Home are asked about once an hour per show, all shows at the same time, and a catalog that fails doesn't take known ones away (`MediaCatalog.EpisodesAsync`). Home waits for them 1.5 s at most.
- The site's scripts and styles are sent compressed (copies made by `scripts/compress.mjs` at build time), and so are pages and API answers. Each page's script is a file of its own; the rest come one by one once the first page stands, unless the browser saves data.
- The site and the app keep loaded data for 30 minutes and 2 hours, so going back shows it at once while it is asked again. The app also writes it to its private cache folder when it goes to the background and starts with it; signing out, an update and a week without opening the app remove it. Logs, the developer's page and search are never written.
- When an administrator deletes a background, whoever used it no longer sees it on their own profile or has trouble saving the profile.
- No migrations and no new settings.

## v0.3.8 streaks, places, hero combos and the whole Android app

- The app starts events and votes, and has the usual week and everyone's free hours.
- New in the app: members with what they want to play and birthdays, profiles, the leaderboard, coins (history, appeals, renting roles, bets), esports with bets, and the soundpad. Links to these pages open there. Penalties and playoffs too.
- Also new in the app: clips (filters, favorites, sharing), news of games, my games with marks and play time, and inventories with prices, changes, price alerts and the leaderboard. Game accounts, own and group stats, price checks, trade links and alerts by search too.
- The app shows people's looks (moving on profiles and the Looks page, still in lists and for those whose phone has animations off; More has the switch for other people's) and has the page to try them on and rent them. One's own profile has activity, the birthday with alerts, the watchlist and what the mini profile shows, and a new picture is chosen on the phone and moved into place.
- The app has the rest of the dashboard: group settings, the games pages (metas, lineups, positions, mastery, ghosts, maps), the voice map with work hours, posts of an event and handing it over, ending votes and extra votes, the bell, search with pins, help, every block of Home and their order, and all colour themes.
- For administrators the app has activity, newcomers, linked accounts, logs, members' records, roles and rights, every server setting with the shop, looks, backgrounds and bans, and the sounds with cutting. The developer's page and the bot's settings are for its owner.
- Pages of the app that sort lists, such as one's own profile, no longer close it: the phone's JavaScript engine lacks `toSorted`.
- A screen of the app that fails shows its error and "Try again"; the app stays open.
- Streaks (`/streaks`, `StreaksController`, `RemindStreaksJob`, on the site and in the app): any member adds something they do every day, such as a TikTok streak, with the days it has gone on, the first reminder of the day, how often it repeats until the day is marked as done, and where it comes: a private message, a channel where both the member and the bot can write (only they are mentioned), or the app and the bell. Discord reminders have a button that marks the day, and a newer one replaces the older. Do-not-disturb puts reminders off, and they stop at midnight in the server's time zone. Members mark the days themselves, as HappyMix can't look into other apps.
- Places (`/places`, `PlacesController`, on the site and in the app): a map of where members have been, with visits of 1 to 5 stars, a review, the day and who was there too, the place's type and price, and filters by them. Members add a place by a Google Maps link, coordinates, a name and address (the address alone is asked when OpenStreetMap doesn't know the name), a press on the map, or "I'm here now", which reads the location once. Everyone on the server sees all of it. Someone marked on a visit can take themselves off it for good; a place that others have visited is removed only by an administrator.
- The map is OpenStreetMap's (`places/map.ts`, no library or key), shared by the site and the app; browsers and phones load its pictures from `tile.openstreetmap.org`. Names are looked up in Nominatim by the bot, at most one question a second (`PlaceFinder`), which also follows short Google Maps links, only between Google's addresses. The app asks for the location permission (`expo-location`) at the first press.
- Hero combos (`/games/dota-2/combos`, `HeroCombosController`, on the site and in the app): the Dota 2 heroes that win together, 2 to 5 of them, by lane or positions, with chosen heroes, by rank, and ordered by strength, by how much better they do together than apart, or by their lane. Needs `Stratz__ApiKey`, like the hero meta.
- Pairs are counted by STRATZ (`matchUp` and `laneOutcome`, the last one or two full weeks of the patch, about 17 requests once a day for each rank someone opens). Bigger combos are estimated from their pairs (`HeroCombos.cs`) and marked so.
- Two migrations, `AddPlaces` and `AddStreaks`; they only add. No new required settings.
- Only the site has videos as backgrounds and the approval of a link between two Discord accounts.
- A few rules of the site moved out of its pages (`rankName.ts`, `boards.ts`, `coins/kinds.ts`, `colorOf.ts`, `looks/kinds.ts`, `looks/badges.ts`, `settings/words.ts`, `home/words.ts`, `lib/schemes.ts`), so the app uses the same ones.
- The workflow "Android app" signs the APK with the app's own key once `tools/new-app-key.ps1` has made one (secrets `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD`), and gives every build a higher version code, so Android takes it as an update.

## v0.3.7 Android app, first part

- `src/HappyMix.Mobile` (Expo, React Native): Home, events, votes and this week's hours, in three languages and two themes.
- Groups in the app: finding, joining and starting them, plans, members, games, watchlists and own messages. The calendar with celebrations and vacations, and parcels with their route.
- Starting events and votes, usual weeks, group settings and stats, admin pages and settings are on the site.
- Phone sign-in (`/phone/sign-in`, `POST/DELETE /api/v1/phone/sign-in`, `PhoneSignIns`): the browser brings back a code that works once and only with the app's secret; the token is saved as a hash and ends after 90 days without use. Requests with it need no antiforgery token, and a wrong one never falls back to the cookie.
- Notifications in the app (`PhonePushes`, `FirebaseMessaging`, `GET/PUT/DELETE /api/v1/phone/push`): the bell's notices and reminders of events, in the app's language, never during do-not-disturb. Each person chooses among ten kinds (`PushChoices`, `PUT /api/v1/phone/push/choices`). By default a phone gets what only the dashboard tells: a notice whose Discord message was sent (or waits), or that named the person in the group's channel, comes only with "Also what Discord sends me", and starts of matches and parcels are off. A phone's address is kept with its sign-in and deleted with it. Off until `Firebase__ServiceAccount` is set and the APK is built with `GOOGLE_SERVICES_JSON`; the app's README has the steps.
- Pages for 404 and 403 in three languages instead of the browser's empty one (`ErrorPages`, `Error.html`), in the site too: members who open an admin page read that it is for administrators.
- Fixed: the bell's store could take a new notice for a repeat (`last_insert_rowid()` on another connection), so open tabs weren't told about it.
- The site's rules for groups, the calendar and parcels moved out of its pages (`rules.ts`, `days.ts`, `lib/dates.ts`), so the app uses the same ones.
- CI checks the app, and the workflow "Android app" builds an APK for testing.
- Two migrations, `AddPhoneSignIns` and `AddPhonePushes`; they only add. No new required settings.

## v0.3.6 shorter role lists

- Fixed: a member's roles on Roles and rights leave out roles of groups and game news; so do the People tab and the choice of a role to merge into.
- Fixed: the shop offers only roles that decorate. Roles of groups, game news, alerts, separators and personal ones are refused by the API too; one that is in the shop already can still change its price or leave.
- A role named "News · …" counts as a game news role even when its news is gone.
- Tests: the parcel test waits until the server removed its parcel. No migrations.

## v0.3.5 fix of pages with roles

- Fixed: `DiscordServerRoles` threw "default instance of ImmutableArray" on servers with a channel whose permission rules Discord.Net never filled in, which broke Members, member cards and Roles and rights. Such a channel now counts as having no rules. No migrations.

## v0.3.4 roles and rights, parcel routes and more backgrounds

- Backgrounds of the server: administrators add up to 24 pictures or GIFs under Settings > Coins (`ServerBackgrounds`, `GET/POST/PUT/DELETE backgrounds`), as large as the server's limit for GIFs. Members pick one in their mini profile (`Scene`) instead of colors or a picture; removing one brings those back.
- Videos as backgrounds, for a member's own picture and for the server's: up to 10 seconds are chosen on a strip (`VideoCut`, `PartTrack`, shared with the soundpad) and the browser turns them into a moving WebP, or a GIF where it can't write WebP (`gifenc`). It is made smaller when it would be over the server's limit. The video itself is never uploaded.
- 21 more looks: four frames, six badges, three name styles, three nameplates and five card effects.
- Roles and rights (`/roles`, `RolesController`, administrators only). `RoleBook` sorts roles into kinds by what HappyMix uses them for, their rights, name, channels and people; profiles show staff, booster, shop and display roles unless an administrator chose otherwise (`RoleDisplay`), and a member can hide theirs (card part `roles`). `ServerRights` lists the 43 Discord permissions the page changes; others a role has stay. Ready sets are in `RolePresets`, a server saves up to 20 more.
- Exact rights of one member (`RightsPlanner`): roles that bring a right that wasn't chosen are taken, and what is missing comes from a role of the server with exactly those rights, from a copy HappyMix already made, or from a new one, in that order. A copy ("<role> · HappyMix", `RoleCopies`) stands right below its role with the same color and channel rules, minus the rights that were taken; profiles show it as that role. Members who lose the same rights share one copy (`PersonalRoles`), later changes of the role reach its copies, and a copy nobody has is deleted. Rights without a role to copy go into "<member> · HappyMix". The page shows the outcome first.
- A role can follow a ready or saved set (`RoleSets`). When its rights differ, the page and the advice say so, and `PUT roles/{id}/set` resets them.
- Labels (roles without rights, coin shop and booster roles) are dressed on the dashboard (`RoleLooks`, `role-look-*` in `looks.css`, still with reduced motion) and listed right after administrators' roles. HappyMix refuses rights for them, doesn't sell roles that give rights, and advises to take rights from those that have some. `POST roles/{id}/raise` moves one right below the administrators in Discord, after a warning that moderators below it can't act on its holders.
- Advice (`RoleAdvisor`): strong rights for everybody or most people, many administrators, roles with the same name, people or rights, unused and empty roles, roles above HappyMix's. Merging gives everybody the role that stays before the other is deleted. Nothing is called unused without the whole member list.
- Discord's order of roles holds for the administrator too: nobody changes roles at or above their own highest one through HappyMix, and HappyMix gives only rights it has. Changes carry the administrator's name in Discord's audit log. HappyMix needs Manage Roles. Otherwise the order of roles and the access rules of single channels stay in Discord.
- Route details of parcels (`GET parcels/{id}/road`, `NovaPoshtaClient.RoadAsync`): every step, past and expected, in the reader's language, and the size. They come from the address Nova Poshta's own tracking page uses (`api.novapost.com`), which isn't documented, only when someone opens them and at most once a minute. Nova Poshta hides the route of received parcels, so the last one seen is kept.
- Fixed: Undo on the availability page could take back an older change when changes were made quickly.
- Four migrations, `AddRoles` to `AddParcelRoads`; they only add. No new required settings.

## v0.3.3 item preview, calendar, parcels, profile looks and a shorter command list

- Inventory, CS2 prices from Steam or CSFloat (`prices=csFloat`, `ICsFloatPrices`: CSFloat's public price list, no key). With `CsFloat__ApiKey` each item gets CSFloat's cheapest listing with the same float or a lower one (`ICsFloatListings`, `RefreshFloatPricesCommand`: 20 per run of the inventory job, each again after a day, `FloatPrices`). CSFloat gives a key only after a purchase or sale there; without one it is the lowest price of each kind. Value, chart and alerts stay on Steam's prices.
- Item preview (`ItemSheet`): float, pattern, stickers and charm of each copy, read from Steam's inventory (`InventoryPieces`, `ItemInspection`); Inspect in game; SteamAnalyst's 3D viewer in a frame, a light and a full one, loaded only when chosen (`ISkinViewer`). It needs `SteamAnalyst__EmbedKey`, a public `pk_3d_` key limited to the dashboard's domain; without it there are no 3D buttons.
- The inventory of any member who shares theirs is picked from a list. Trade links (`PUT`/`DELETE inventory/trade-link`, `SteamAccounts.TradeToken`): only for one's own proven Steam accounts, shown to those who may see the inventory. The bot can't fill in or send an offer.
- Profiles: GIFs and Discord banners, a second color, fonts and nameplates as new looks; server settings for GIFs, their size and the prices.
- Weekly titles pay coins (`coins.weeklyTitle`, 100 unless changed, 0 for none), saved together with the title. `PriceBetsCommand` gives open bets without a coefficient the bookmakers' one once there is one.
- More changes reach open pages at once (`LiveTopics`); lists and buttons show when they wait. An opened menu group scrolls into view.
- Parcels (`/parcels`, `ParcelsController`): a member follows Nova Poshta parcels by number; the `check-parcels` job asks every 30 minutes (`NovaPoshtaClient`, public tracking) and tells what changed by DM, held during do-not-disturb, and in the bell. A phone adds contents and costs. The member's own API key finds incoming parcels through a method that isn't in Nova Poshta's documentation, so that part may stop working. Phones and keys are encrypted with the dashboard's key ring (`Dashboard:KeyDirectory`); losing it means entering them again. Up to 40 on the way per member; received and removed ones go after 60 days.
- Calendar (`/calendar`, `CalendarController`): a month with celebrations, members' birthdays and vacations. HappyMix's own celebrations are in `CelebrationCatalog` (27 Ukrainian, 38 international; Orthodox Easter and Trinity are counted), their names and explanations in the `App_Day_*` and `App_DayAbout_*` texts. Any member adds celebrations, every year or once (up to 200 per server), and changes their own; administrators change any added one and turn any celebration on or off for the server. Vacations are per server, up to a year long and 20 per member; administrators can remove them. Nothing is posted in Discord.
- Seven migrations, `AddProfileStyles` to `AddCalendar`; they only add, and make CS2 inventories due for a read. No new required settings.
- 57 slash commands instead of 97. Removed, with the same thing on the dashboard: `/links` (My accounts, Account links); `/settings` except `show`, `channel` and `notifications` (Admin → Settings); `/group` `decline`, `delete`, `edit-description`, `open`, `tags`, `withdraw-request`, `repair-roles`, `games`, `game-edit`, `game-remove`; `/availability` `add`, `edit`, `dashboard`; `/availability remove-weekly`; `/game-news` `delete`, `sources`; `/utility scan`. Also removed: `/group me` (use `/group list`), `/event groups` (groups are suggested) and `/ping`, with `GetBotStatusQuery`. The dashboard's own commands and data are unchanged.
- Suggestions instead of copied IDs: `EventAutocomplete` offers only the events the command can be used on, `EventDateAutocomplete` their dates in the event's time zone, `NextDaysAutocomplete` the coming days in the server's, `AvailabilityWindowAutocomplete` one's own windows. `/event` options are now `event` and `date`; an empty date means the only one left. `/event cancel` cancels a whole series only with `whole-series`.
- `/help` answers in one message, suggests topics and shows administrator commands only to administrators, as does `GET commands` for the Help page.
- `/games`, `/watch`, `/utility` have their own introductions. Every command text now has Ukrainian and Russian translations; most were in English only (`Guide.*.resx`); `EveryHelpTextIsTranslated` checks this.

## v0.3.2 price changes

- Inventory > Price changes (`GET inventory/changes`, `GetPriceMovesQuery`): the last price of each item against the one 1, 7 or 30 days before, per item and for all copies. Prices are kept per item and UTC day for 100 days in `ItemPriceDays` (migration `AddItemPriceDays`, filled with the prices known at the upgrade), written by `SavePriceAsync`.
- Fixed: `DashboardDiscord.ChannelsAsync` threw "Unknown channel type" on servers with a kind of channel Discord.Net doesn't know, which broke My activity and could break the channel names of News.
- API errors are logged with the server from the address (`UseHappyMixApiErrors`), so they are on that server's Logs page; before, only bot owners who turned on bot-wide entries saw them.
- The group week includes do-not-disturb and doesn't count those hours as free (`HourSpans.Of`, shared with Everyone's hours).
- Bookmakers: `SeriesBets.NoCoefficient` tells when a series has none; "Natus Vincere"/"NAVI" and "Junior"/"Jr" are the same; every read is logged with the series it had.
- The account stays at the bottom of the side menu, only the pages above it scroll. Clean-up lists have the same height.

## v0.3.1 new dashboard

- The Razor (MVC) dashboard is gone. A React app (`src/HappyMix.Web`: React, TypeScript, Vite, TanStack Router and Query, Tailwind, Base UI) is built into the image and served at `/app`; `src/HappyMix.Api` is its JSON API (`/api/v1`, OpenAPI document in `src/HappyMix.Web/openapi.json`, typed client generated from it). Still one process and one container.
- Old addresses (`/events/{guild}`, `/groups/{guild}/{id}`, `/links/{guild}/approve/{id}`…) lead to the pages that replaced them (`SitePages.UseOldAddresses`, `src/lib/address.ts`), so links in Discord messages, notices and bookmarks keep working. Signed-out people sign in first.
- On the server without MVC views: `/login`, `/logout`, `/language`, `/account/sync` (`SignInController`), Steam sign-in (`SteamSignInController`), live updates over server-sent events (`LiveController`), and `/preview` in Preview mode.
- Menu with pinned pages, Ctrl+K search, 12 color schemes, phone bar, Home with blocks each member can move or hide.
- Plan: events, votes and availability; an event can have its own notification route. Groups: tabs, background pictures, notifications.
- Mini profiles with a chosen background, and looks rented with coins (frames, badges, name styles, card effects) with prices per server and an option to make them free for admins.
- Games: CS2 lineups and positions, Dota 2 meta, League of Legends, Phasmophobia; Esports with group stages and whole playoffs.
- Settings: one page with search, defaults and one Save. New server settings (`AddServerRules`): birthday hour, leaderboard minimums, invitation lead and limit, appeal and vote time, clip checks, linked account limit. New for the bot's owners (`AddBotSettings`): log retention, defaults and job intervals, applied without a restart.
- Clean-up treats linked accounts as one person.
- Bets at bookmakers' coefficients (`coins.odds`, off by default): `IBookmakerOdds` / `OddsLinkClient` reads match winner prices from OddsLink (one request per game every 2 hours, only while someone looks; the middle price of all bookmakers). `BookmakerLines` finds the series by team names and time. A bet keeps its coefficient (`CoinBet.Pays`) and the server pays it, up to `coins.maxBet` coins per member and series; series without one use the shared pool as before. Needs `OddsLink__ApiKey`.
- Earned looks: ten looks with a `LookFeat` and a goal that each server can change. `AwardLooksCommand` runs with `CoinsJob`, gives them for good and adds a notice.
- Ten migrations, `AddDashboardPreferences` to `AddCoefficientsAndEarnedLooks`; they only add. The deploy script backs the database up first. Going back means deploying the v0.2.19 image.
- No new required settings. About 2,000 texts used only by the old pages were removed from the `.resx` files.

## v0.2.19 soundpad trim

- Settings > Soundpad: picking an upload shows its waveform (Web Audio); drag the edges or the part to choose what to keep, limited to the longest clip, and listen before saving. The form sends `cutStart`/`cutEnd` (ms) and `FfmpegSoundCodec` applies them with `-ss`/`-t`. A saved sound's edit section can cut it shorter (`UpdateSoundCommand.Cut`, `ISoundpadStore.ReplaceAudioAsync`); only the cut audio is stored, so a cut can't be undone.
- `FfmpegSoundCodec` reads uploads from a temp file instead of stdin, so MP4/MOV files with the index at the end convert.
- The picture field is a tile with a live preview; the emoji field has a menu with the server's own emoji (`IServerEmotes`, from the gateway cache) and popular emoji. Server emoji show on the pads, falling back to the speaker icon when deleted.
- No migration.

## v0.2.18 libdave 1.2.2

- Soundpad audio was still silent after v0.2.17: libdave 1.3.0 dropped the recognized-user arguments of `daveSessionProcessWelcome` and `daveSessionProcessProposals`, which Discord.Net 3.20 still passes, so it knew only the bot and rejected every MLS welcome ("MLS welcome lists unrecognized user ID").
- The Docker image now downloads libdave v1.2.2 (Linux X64/ARM64 boringssl builds, checked by SHA-256), whose C API matches all 45 functions Discord.Net calls. Move to 1.3+ only with a Discord.Net that calls `daveSessionAddRecognizedUser`.

## v0.2.17 soundpad audio

- Soundpad audio was silent: the bot spoke, but clients couldn't decrypt it. Discord.Net 3.20.2 rejected Discord's DAVE MLS welcome ("unrecognized user ID") and read transition ids in the wrong byte order ("Unexpected transition id").
- The bot now uses Discord.Net 3.20.2 rebuilt with upstream fixes discord-net/Discord.Net#3288 and #3306, as `3.20.3-hm.1` packages in `vendor/discord-net/packages` (sourced through `nuget.config`, copied into the Docker build). `tools/build-discord-net.sh` rebuilds them from `vendor/discord-net/patches`; drop all of it once a Discord.Net release has both fixes.

## v0.2.16 soundpad

- `/soundpad/{guild}` (side menu): call the bot into your voice channel, send it away, sounds as pads with picture or emoji, length and price, balance, a live cooldown and the last plays. Each play is paid in coins (`sound` in the coin history) and given back when it can't be played.
- Settings > Soundpad (`/settings/{guild}/soundpad`): on/off, who can call the bot and its price, stay in the channel (rejoined after a restart through `SoundpadSettings.LastChannelId`) or leave after N idle minutes, leave when alone, moving a busy bot, per-member cooldown, sounds per minute, queue size, longest clip, volume, must be in the bot's channel, free for admins; sounds (upload, name, price, volume, picture up to 1 MB, Discord emoji, on/off, delete, browser preview); members who may not use it, with a reason; the last plays; a voice test (opus, libsodium, libdave, DAVE, ffmpeg, join and a beep).
- Discord: `/soundpad panel` (buttons, 20 sounds a page; admins can post it for everyone), `/soundpad play` (autocomplete), `/soundpad call`, `/soundpad leave`, answering in the server's language and following the same rules.
- `SoundpadPlayer`: one Discord.Net voice connection per server, a queue played one by one (ffmpeg decodes, volume applied in code), idle and alone checks every 30 s. `DiscordSocketConfig.EnableVoiceDaveEncryption` is on when libdave is present.
- `FfmpegSoundCodec`: uploads become Ogg Opus, cut to the longest clip and loudness-normalised; stored in SQLite (migration `AddSoundpad`).
- Docker image: `libopus0`, `libsodium23`, `ffmpeg` and Discord's prebuilt `libdave` v1.3.0 (checked by SHA-256), linked into `/app` under the names Discord.Net loads.
- Preview: pretend voice and codec.

## v0.2.15 richer Members tabs

- `_ServerStats`: rows show the member's Discord name; with several shown accounts each row gets a "main" / "twink" tag (plus the account's label when it isn't a profile link or a Steam ID). `Features_MembersTwink` is gone.
- CS2 rows: a level ring, the Elo with a bar to the next level (`GameStats.FaceitLevelRange`), ADR and the last five results; an opened row renders `_Cs2Member` (lifetime numbers, form, every map, the member's saved FACEIT matches of 30 days, shown under their first account only).
- `ParseCs2` keeps FACEIT's `Wins`, `Longest Win Streak`, `Current Win Streak`, `Recent Results`, `ADR`, the player's country, region and avatar, and per-map wins, K/D and headshots, for up to 8 maps (was 2). Older cached cards show the new numbers after their next refresh.
- `ServerStats.Matches`: for CS2, the saved FACEIT matches of the shown members from the last 30 days.
- Dota 2 and League of Legends rows open to the My games card (`_DotaMore`, top heroes and profile links; `_LolCard`) next to the match history.
- Own stats (`_OwnStats`, the LoL page's stats tab) use the same wide layout: the card next to the match history; CS2 shows `_Cs2Level` and `_Cs2Member` with `MyStats.Cs2Matches` (the person's saved FACEIT matches of 30 days). The ARAM check from the LoL stats tab returns there (`back=stats`).
- Preview: richer FACEIT players with saved matches; Dota 2 cards are saved again on every start, since the real OpenDota doesn't know the made-up accounts.

## v0.2.14 CS2 Members tab, Dota 2 accounts without a card, member details

- CS2 Members tab on `/game-features/{guild}/cs2`: `GetServerStatsQuery` with `StatsGame.Cs2` (already supported) is now shown through `_ServerStats`, listing the shown Steam accounts of sharing members that have a FACEIT card, highest Elo first; `ServerStats.Cs2Enabled` shows "CS2 stats are off" when `Faceit__ApiKey` isn't set.
- Dota 2 Members tab: shown accounts whose Dota 2 card has no profile (no public data, not known to OpenDota, or an OpenDota error) are listed under "Sharing, but no Dota 2 card yet" with the reason, instead of being left out.
- `GameStatsDirectory.GetDotaAsync`: a 404 from OpenDota (an account it has never seen) is `StatsStatus.NoPublicData` with what to do, not an error; `LookupFailedException` carries the HTTP status.
- Member details for administrators at `/settings/{guild}/members/{user}` (a Details button on Settings > Members): `GetMemberDebugQuery` gathers linked Discord accounts and the one data is kept under, the Discord profile sync, Steam and Riot accounts, stats sharing and every cached card (status, last try, last success, reason), play and Live settings, play sessions, groups, weekly and dated availability, do-not-disturb, held messages, voice habits, activity, coins and open bets, newcomer and regular marks, and inventory checks; the page adds what Discord shows now (roles, voice state, status, activities). Settings > Members search also matches a Discord user ID.
- Preview: `PreviewFaceit` answers `open.faceit.com` with four FACEIT players and the seeder saves their CS2 cards; one twink has no public Dota 2 data.

## v0.2.13 game item search, translations and tabs

- Steam inventory reads keep each item kind's tags (`ItemTags`) and what Steam calls them (`ItemTagNames`). Spare reads of a refresh (what's left of `ScansPerRun`) fetch inventories in Ukrainian and Russian (`l=ukrainian` / `l=russian`) for item names (`ItemNames`) and tag names, at most every 12 hours per account (`InventoryLanguageScans`). Migration `AddItemCatalog` makes every inventory due again, so tags fill in.
- `ItemSearch` gives each game the Steam Market's facets (Dota 2: Hero, Rarity, Quality, Type, Slot; CS2: Type, Weapon, Exterior, Quality, Rarity, ItemSet): values in one facet are OR, facets are AND, and counts follow the other picks. Search matches the start of words, so "ak" finds AK-47 and not StatTrak.
- The Inventory page is split into routes: `/inventory/{guild}` (overview), `/items`, `/items/dota-2`, `/items/cs2`, `/alerts/{game}`, `/accounts`, `/board`, and the same under `/{member}` for shared inventories. `ItemQuery` holds an item list's state (`sort`, `q`, `show`, `min`, `hide`, `t`, `per`, `page`); links keep it, and it is remembered in a cookie per list (`clear=1` forgets it). Numbered pages, "go to page", 24/48/96 per page.
- Price alerts: `GetItemPickerQuery` lists every item kind seen in any linked inventory (names only), with the game facets; alerts' targets can be changed in the list. Forms return to the page they were sent from (`back`).
- Steam's market pages are rendered on its servers now (the JSON `market/listings/…/render`, `market/search/render` and `market/appfilters` answer "Page Not Found"), so alert item pictures come from the first `economy/image` on the listing page.
- Game features: Dota 2 and CS2 have an "Items & prices" tab linking to their item search. My games is split into tabs (Games, What I play, Accounts, Stats); old `#accounts` / `#stats` links still open the right tab.
- Home: summary tiles (voice, next event, coins, Steam value), one card per area, pages grouped as in the side menu; group links stretch across the card and show Watchlist, Stats and Live only when the group uses them (`HomePage.TabsOf`).
- Refresh queue: `GetRefreshPlanQuery` / `InventoryValuation.PriceQueue` list what the Steam refresh does next (alerts, never priced, older than a day); shown at `/inventory/{guild}/queue`.
- Developer page `/dev/{guild}` for `Dashboard:OwnerIds`: Quartz jobs with last and next runs and "Run now", the refresh and bet queues, the API limits the bot keeps to, and members' inventory currency and sharing, changeable for them. The preview makes its sample admin an owner.
- Coins: the job's steps run on their own (one failing no longer stops the rest); appeal notes and the /buy and /play questions are passed as templates (`NotificationText.Template`), which fixes the crash that kept every bet unpaid. Bets follow a series put off to a later start and are refunded `CoinRules.SettleTimeout` (3 days) after a start that never finished.

## v0.2.12 inventory sorting, filters and pages

- `InventoryValuation.Sort` orders the Inventory item list: `value` (default, total), `price` (one item), `count`, `name`, `cheap`. Unknown prices go last; items that can't be sold come first in `cheap`.
- `InventoryValuation.Filter` narrows it by game, name search (shown or market name), state (`Shows`: all, priced, unpriced, unsellable), a lowest price each (typed in the shown currency, compared in USD) and `hideUnsellable`.
- `/inventory/{guild}` and `/inventory/{guild}/{member}` take `game`, `sort`, `q`, `show`, `min`, `hide` and `page`; `InventoryPage.ItemsLink` keeps them all, and a new filter or order goes back to page 1.
- The 60-item cap is gone: `InventoryPage.PageSize` is 50 with the shared `hm-pager`; out-of-range pages clamp.

## v0.2.11 Steam inventory value and price alerts

- Inventory page (`/inventory/{guild}`, Me group; `/inventory/{guild}/{member}` for members who share): CS2 (730) and Dota 2 (570) items of every verified Steam account of the member (twinks included) priced from the Steam Community Market, with item pictures, per-game totals, day/week/month change, a daily value chart, items list, account read states and the server board of sharing members.
- `SteamMarket` reads `steamcommunity.com/inventory/{id}/{app}/2` (up to 3 pages of 2000), `market/priceoverview` (`currency=1`, lowest listing, else median) and `market/listings/{app}/{name}/render` (pictures of alert items nobody holds). Calls are spaced (5 s inventories, 4 s market) and paused 15 minutes after a 429.
- `SteamInventoryJob` (every 10 minutes) sends `RefreshInventoriesCommand`: up to 6 due inventory reads (12 h, 1 h after a failure), 20 due prices (alert items after 1 h first, then never priced, then older than 24 h) and 5 picture lookups; saves each member's value for the UTC day and returns price alerts.
- Currencies: USD, EUR, UAH per member (`SetInventoryCurrencyCommand`, POST `/inventory/{guild}/currency`). Prices stay in USD; `NbuExchangeRates` reads bank.gov.ua rates at most twice a day and the page converts. Alert targets keep the currency they were set in.
- Price alerts (`AddPriceWatchCommand`, up to 25, POST `/inventory/{guild}/watch`, `/watch/remove`): a DM with an embed (item picture, market link) and a `PriceAlert` bell notice once the price is at or under the target; armed again after the price goes back above it.
- Sharing (`SetInventorySharingCommand`, POST `/inventory/{guild}/share`): off by default; others get a redirect while it's off. Alerts are never shown to others.
- Migration `AddSteamInventory`: `InventoryScans`, `InventoryItems`, `MarketPrices` (cents), `InventorySnapshots`, `InventoryUsers`, `ExchangeRates`, `ItemIcons`, `PriceWatches`.
- Preview: `PreviewSteamMarket` answers inventories, prices, listings and NBU rates from a made-up catalog; pictures at `/preview/items/{n}.svg`; seeded 45 days of values, a private inventory, an unproven twink, three sharing members and two alerts (one already under target, so the first run DMs the preview outbox).

## v0.2.10 voice heat map and suggested hours

- `VoiceHabitTracker` (hosted, with activity tracking on) samples voice channels every minute: weight 1 with another unmuted person, playing or streaming; 0.5 alone and quiet; 0 in the member's "I work in voice" hours, deafened or in the AFK channel. `VoiceSampler` holds muted minutes and drops them after `VoiceHabits.MuteGrace` = 30 minutes. Minutes go to `VoiceHours` (migration `AddVoiceHabits`, also `VoiceWorkHours` and `VoiceSuggestions`) through `IVoiceHabitStore`.
- `VoiceHabits.Pattern`: 168 hourly cells averaged over 8 weeks; consistent after 14 days, 5 hours and similar last two weeks. `Compare` flags a mismatch when over 40% of voice time is outside the weekly hours or over 80% of those hours go unused; `Suggest` turns usual hours into weekly ranges.
- Availability page (Weekly): `_VoiceHabits` with the heat map, the suggestion card (POST `/availability/{guild}/voice/apply`, `/dismiss`) and work hours (`/voice/work`, `/voice/work/remove`). `/availability/{guild}/voice/{member}` shows someone's map to admins, or to everyone once consistent.
- `BoardRows.Build` adds `AvailabilitySource.Voice` tentative ranges for members with a consistent pattern and no hours of their own (group boards and Members availability).
- `VoiceHabitsJob` (every 6 hours) sends one `VoiceSuggestion` bell notice per mismatch, again only 30 days later, and prunes old minutes.
- Preview: seeded voice hours for Oleh, Dmytro and Anna.

## v0.2.9 /guest-invite, bets settled in turn, older LoL matches

- `GuestInviteModule` (`/guest-invite`, administrators): `uses` (1, 5, 10, 0 = no limit), `expires` (1, 24, 168 hours) and `channel` (default: the current one) as choices; it calls `NewcomerWatcher.CreateInviteAsync` like the dashboard and answers only the admin.
- `SettleBetsCommand` takes due series in turn (`CoinRules.InTurn`: up to 10 per run, starting point moves every 5 minutes), so unsettleable series no longer starve newer ones. `PandaScoreTeamHistory.GetMatchAsync` falls back to `{game}/matches?filter[id]=` when the single-series call is refused, and logs it.
- `RiotDirectory` also reads every saved match without players (not only the latest 10 ids), so matches saved before v0.2.8 get their players on the next refresh.

## v0.2.8 whole LoL matches, Members tab, ARAM players

- `LolMatch.Players` keeps every `LolPlayer` of a match (Riot ID, champion, KDA, CS, damage, gold, vision, items); `RiotJson.Match` reads all participants, and `RiotDirectory` reads saved matches without players once more. `_LolMatchPlayers` shows both teams on the LoL page and in group games together.
- `GetServerStatsQuery` (Dota 2 or LoL) lists the shown accounts of every sharing server member; `_ServerStats` is the Members tab on `/game-features/{guild}/dota-2` and `/league-of-legends`, each row opening to `_DotaGames` or `_LolMatches`. The sharing texts now say the server sees shared stats.
- ARAM label: `LolStats.AramGames` / `IsAramPlayer` (any ARAM, queue 450, in the last `AramWindow` = 10 matches) for linked accounts. `FindAramPlayersCommand` (POST `/game-features/{guild}/league-of-legends/aram`, `/groups/{guild}/{group}/stats/aram`) asks Riot about a match's other players (`IRiotDirectory.CountAramAsync`: latest ids vs ARAM ids, two calls), keeps answers a day in `LolAramChecks` (migration `AddLolAramChecks`) and stays under `AramPlayersPerWindow` = 30 players per 2 minutes.
- Preview: matches have ten named players, the queue filter is answered, and Dota 2 cards are seeded for five members.

## v0.2.7 League of Legends stats

- Riot accounts (`RiotAccounts` table, migration `AddRiotAccounts`, `IRiotAccountStore`, `RiotAccountRequests.cs`): up to `LolStats.MaxAccounts` = 5 per person, Riot ID + server (15 platforms in `LolStats.Regions`), main account and per-account visibility.
- `RiotDirectory` reads `Riot:ApiKey` (env `Riot__ApiKey`) and calls account-v1, summoner-v4, league-v4, champion-mastery-v4 and match-v5; champion names come from Data Dragon. Without a key, linking is off. Cards are cached in `GameStatsCache` with `Game = Lol` (the puuid in `SteamId`), keep the last 20 matches and refresh with the Steam cards.
- Dashboard: My games has Steam / Riot Games / Discord account tabs and a Dota 2 / CS2 / LoL stats switcher; `/game-features/{guild}/league-of-legends` (`LeagueOfLegends.cshtml`) has stats, matches and mastery tabs; groups show `_GroupLolStats` beside the Dota 2/CS2 panel.
- `SetStatsAccountsCommand` with no Steam account picked keeps sharing on while a Riot account is shown.
- Preview: `PreviewRiot` fakes the Riot API; `PreviewSeeder` adds the "League five" group and LoL to "Dota squad".

## v0.2.6 no negative coins, many bets, coin votes, penalty appeals, guest invites

- Migration `ZeroNegativeCoins` adds one `adjust` entry per negative balance; `ICoinStore.TakeUpToAsync` takes `MIN(amount, balance)` in one INSERT, so penalties never go below zero (`PenalizeCommand` returns what was taken).
- `ManyBetsPerSeries` replaces the one-bet index; `CoinRules.Odds` (pool ÷ backed) shows on the Esports page and bracket. `DiscordMatchAnnouncementPublisher` lists bets in starting posts and winners/losers/returns in result posts (capped at 960 characters).
- Coin votes (`Polls.CoinVotes`, `PollBoosts`): `BoostPollVoteCommand` sells up to `MaxExtraVotes` = 5 extra votes; price `VotePrice` = max(10, 5 × voice per hour), total cost price × n². Coin votes and appeals post as the bot's card (not a native poll); coin vote cards add a `poll:boost` menu.
- Appeals (`CoinAppeals`, `AppealRequests.cs`): an `Appeal` poll for the admins minus both sides, posted in the penalty channel; `CoinsJob` resolves it once everyone voted or after 24 h (overturned: refund + same penalty for the giver; upheld: same penalty again; tie: nothing).
- Guest invites (`TemporaryInvites`, `Newcomers.WaitForVoice`): `NewcomerWatcher.CreateInviteAsync`; on join, `TemporaryInvites.Used` compares invite use counts (needs Manage Server); the guest is temporary at once and kept until they have been in voice and left it.

## v0.2.5 bracket bet form on top

- Each `.hm-bk__match` is its own stacking layer (`z-index: 1`), so a later series (the third place match under the grand final) covered an open bet form; the series or third place block holding an open `details.hm-bk__bet` now gets `z-index: 60`.

## v0.2.4 episode notice choices, Liquipedia-style bracket, bets in the bracket

- `WatchDelivery` (one row per person; no row: defaults): `EpisodeDeliveryMode` for group lists (`GroupChannel`: one post in the group's notification channel from `PollMessages.GroupChannelAsync`, mentioning only those who chose it; `Dm`; `Off`) and `PersonalEpisodeMode` for the personal list (`Bell`, `DmAndBell`, `Off`). Everyone not off also gets the bell notice; a personal list's bell goes to the server the choice was saved in. `POST /profile/{guild}/episode-notices` (`personal=true` for the personal list).
- `BracketLayout` places each series at the middle of the winners that feed it (walking back from the grand final) and gives third place matches their own part. `_Bracket` draws columns with header bars; `dashboard.js` draws the lines (`data-match`, `data-prev`) and opens the bet form (`position: fixed`). `POST /esports/{guild}/bet` takes series outside the week from `IEsportsTeamHistory.GetMatchAsync` and a local `returnUrl`.
- `PreviewSeeder` fills each part (groups, events, watchlists, coins, activity) only when missing.

## v0.2.3 Home, coins, episode notices, bracket, local preview

- `/home/{guild}` (`DashboardHome`): the member's groups first (voice, next event, watchlist, `HomePage.GroupTabs` links), then esports this week, then server-wide pages. First in the Community side group; the server picker links there.
- Coins (`ICoinStore`, `CoinRules`, `CoinsJob` every 5 minutes): pay for mic-on voice time and messages, hourly role rentals (`CoinRoles`), pari-mutuel esports bets settled from PandaScore results, admin penalties posted to the penalty channel. Pages `/coins/{guild}?tab=` and Settings → Coins.
- Episode notices (`WatchNotify`, `WatchSent`, `WatchReleasesJob` every 30 minutes): TVmaze and AniList airing dates; DMs for personal lists and a bell notice for group lists, after the list's delay and at its time.
- Esports bracket from PandaScore `tournaments/{id}/brackets`; member cards show last time in voice; games outside Steam use Discord's application icon. Members opens on Overview (`?tab=availability` for availability).
- Local preview (`tools/preview.ps1`, see Run locally): `PreviewMode` swaps Discord.Net's REST and gateway for in-process fakes (`FakeDiscordRest`, `FakeDiscordGateway`, `PreviewWorld`), PandaScore for `PreviewPandaScore`, and `PreviewSeeder` fills `data/preview.db`. `PreviewDiscordTests` keeps the fakes working with Discord.Net updates.

## v0.2.2 side panel groups, Settings tabs, texts per area

- `SideNavOrder.Groups`: Community, Games, Me and Admin (admins only), each a `<details data-side-group>` remembered in localStorage and opened when it holds the page shown. `SideNavOrder.Move` swaps only within a group; the `hm_nav` cookie keeps working.
- Settings tabs (`_SettingsTabs`): General and Esports are panels of one form (`?tab=`, a hidden `tab` field; `dashboard.js` switches in place and opens the panel holding a linked field); Members is `/settings/{guild}/members` with the regulars switches and the member settings list. `/member-settings/{guild}` redirects there.
- Dashboard texts are one resource file per area and language (`DashboardText.Areas`); `DashboardStringLocalizer` reads them all. Tests check every area has three files, each key sits in one area and every `T["…"]` in a view exists.

## v0.2.1 regulars, membership page, members overview, member settings

- `Regulars` (guild, user, who marked, when) and `MembershipSettings` (`LeaderboardRegularsOnly`, `RegularsFirst`). `GetMembershipQuery` gives `Membership` with `Tier` (regular, member, temporary from `Newcomers`), `Rank` and `Order`; `DashboardController.OnActionExecutionAsync` loads it once per server page (`Memberships.Of`), so `_Avatar` rings regulars and lists sorted by name put them first.
- `/newcomers/{guild}` is Membership: Queue, Regulars, Members, Temporary. `POST /members/{guild}/{user}/regular` (admins; also from the member card). Settings → Regulars posts to `/settings/{guild}/membership`. With regulars only, `LeaderboardHandlers` ranks, titles and counts top games for regulars alone.
- Members → Overview (`?tab=overview&show=`): Discord status, role, tier, titles, game now (`PlayingNow`), voice channel.
- Admin → Member settings (`/member-settings/{guild}`, `GetMemberSettingsQuery`): play settings, stats sharing, Steam, group Live choices, quiet time, what Discord shows and what the bot recorded. Changes only for ids in `Dashboard:OwnerIds` (or `Logs:OwnerIds`), each logged.

## v0.1.30 play timeline from Steam and Discord, top games, member cards everywhere

- `PlayingNow` holds one game per member, merged by `PlayTimeline.UpdateAsync` from the raw `LiveSessions` of each source: Steam wins, Discord fills in; the same game from both is one stretch from the earliest start. A Steam-only game survives one missed poll (`PlayRules.SteamGrace`, 5 minutes); `SweepPlayingJob` (5 minutes) re-reads Discord statuses and `CloseStalePlayingCommand` ends games nobody confirmed for 20 minutes at the last sighting. Ended stretches go to `GameDaily` with the sources that saw them.
- `PlaySettings` (no row: everything on): share, Steam, Discord and hidden games. `PlayRules.NotGames` skips apps (Spotify, OBS, browsers…). My Games → What I play (`_MyPlaying`, POST `/games/{guild}/playing` and `/playing/hide`). Group Live lists every member who plays; `LiveMembership.Share` now only means "tell the group".
- Leaderboard: game totals and the top 10 games (`ServerGamesAsync`, week and all time) include the game being played. `GameArtwork` finds small Steam pictures by name (`IGameArtLookup`, cached in `ClipGameArt` as `play:<name>`, 6 lookups per page in 3 seconds).
- Member pictures from `_Avatar`/`_NewcomerWho` carry `data-member`; `dashboard.js` wraps them and the name after them in a `.hm-who` button that opens the member card.
- Discord statuses need the Presence intent in the Developer Portal and `Live__DiscordPresence=true`.

## v0.1.29 leaderboard, weekly titles, member card, compact side panel

- `/leaderboard/{guild}` (`GetLeaderboardQuery`): week (Monday in the server zone) and all-time rankings for voice with the mic on and messages (`ActivityDaily`), game time (`GameDaily`, filled when a play session ends, at most 12 hours per session) and Dota 2 winrate (stats sharers; 5 matches a week from `PlayerMatches`, 10 overall from the cached profile). Bots and temporary members are left out.
- `AwardWeeklyTitlesJob` (every 20 minutes) gives each week's leader a title on Sunday from 23:00 (`MemberTitles`, one per server, kind and week) and a `TitleWon` bell notice. All-time #1s hold a title live. `_Titles` shows them on the profile and on `/members/{guild}/{user}`.
- `[data-member-card]` opens `/members/{guild}/{user}/card`: role, free now/later (availability board ranges), Discord "Playing" status, voice channel, profile link.
- Side panel: the footer stays at the bottom (links scroll), bell/theme/language/collapse are one row of icon buttons, and the Admin group is a `<details>` remembered in localStorage.

## v0.1.28 join queue, temporary members, bell and live updates

- `NewcomerWatcher` (GuildMembers intent, `Newcomers:Queue`, on by default) puts every non-bot join into `Newcomers` (pending, regular, temporary, left). `/newcomers/{guild}` (Queue, Temporary) decides; temporary members are kicked at once or on leaving voice, their `ActivityDaily` rows are deleted and `ActivityTracker.Skip` ignores them. Rejoining after being temporary sets `WasTemporary`; joins from the last 3 days are caught up when a server comes online.
- `DashboardNotices` writes bell notices (`DashboardNotices`, audience a user, `0` everyone or `1` admins, optional repeat key) and `DashboardNoticeReads` keeps each member's read position. Sources: newcomers, `NoticingEventNotifier`, `NoticingGroupNotifier`, `LiveNoticeBehavior` (votes, clip favourites), clip reposts, birthdays today, `PublishMatchStartedAsync`, and permission refusals (50013/50001) seen by `DatabaseLogWriter`.
- `GET /live/{guild}` streams server-sent events from `LiveHub`: `hello` with the build id (tabs reload after a release, or ask if a form was typed in), `notify` (reload the bell) and `refresh` topics that reload `[data-live]` parts (newcomers, voice, events, polls, clips). Tabs close the stream while hidden.
- Birthday reminder picks are compact chips; the old "You get reminders" line is gone.

## v0.1.27 clip cards, clip reposts and checks, split activity charts

- Clip cards: video with length and server-favourite tags, the game and a `⋯` menu (Outplayed, Discord message, **Post in a channel**, admin delete), sender and two `aria-pressed` favourite toggles. Birthday reminders are tiles; groups and members have different icons.
- `POST /clips/{guild}/{clip}/repost` posts the clip through `OutplayedClipWatcher.RepostAsync` in a text channel both the member and the bot can write in (`AllowedMentions.None`, once per clip and channel per 10 minutes).
- `CheckClipsJob` (hourly, 100 clips a run) sends `CheckClipsCommand`: each clip is checked about every 23 hours with `OutplayedMediaReader.CheckAsync` (page 404/410, video 404/410/403 mean missing). Two misses in a row set `Gone`, a later hit clears it and refreshes the video, picture and length; when at least 5 checks and 80% look missing, the run counts as an outage and hides nothing. Migration `AddClipChecks` adds `CheckedUtc`, `Misses`, `Gone`.
- Activity: `ActivityDay` carries `MutedSeconds` and `BotMessages`; the server's daily voice adds up members' time (`ActivityDaily`) and bots' messages are those of the server's bot users. `_ActivityChart` stacks the two parts and shows the pointed day's numbers under the chart.
- Profile lists linked accounts with pictures; the esports week list only shows the open team's matches (`EsportsWeek.For(game, teamId)`).

## v0.1.26 clip library, games together by month, group pictures and birthday times

- `OutplayedClipWatcher` saves Outplayed links (`OutplayedLinks`) from every text channel and thread into `OutplayedClips`, with the channel whose members may see them (`ViewChannelId`, a public thread's parent); deleted messages remove their clips, and administrators can scan the last 1,000 messages per channel.
- `/clips/{guild}` (All, Favourites, My clips, My favourites) filters by game, sender, days in server time and order; members see clips from channels they can open. Favourites live in `ClipFavorites` (user `0` is the server's). Admin delete marks the clip `Removed` and deletes the Discord message.
- `OutplayedMediaReader` reads og:video/og:image (outplayed.tv only) and the clip length from the MP4 movie header with range requests; `SteamGameArtLookup` finds a game's Steam picture by exact name once per game (`ClipGameArt`).
- Games together look back 30 days and keep up to 20 per kind (`MatchRecaps.Shown`); `PlayerMatches.Kind` comes from OpenDota's lobby and mode (`players/{id}/matches?date=30`).
- Group cards show the group picture; birthday reminders keep several times per member (`BirthdayAlerts` keyed by `DaysBefore`, quick picks or typed days 0-365, up to 10).
- Esports: missing CS2 map details are explained on the page and PandaScore's refusal is logged.

## v0.1.25 last games tab, games together by type and esports fixes

- The last 20 Dota 2 games (`_DotaGames`) left the stats cards (`_DotaMore`) for their own Last games tab (`#games`) on the Dota 2 game page, one list per shared account.
- Recent games together on a group's Dota 2 Stats tab get the same CSS-only kind chips, read from the saved match details (`MatchDetail.Ranked`, `Mode`); games without details yet show under All only.
- `PandaScoreTeamHistory` keeps only finished series with a winner for recent results (it asks for three times as many to fill 10) and uses `scheduled_at` when `begin_at` is empty.

## v0.1.24 esports page, picture window, muted time and last Dota 2 games

- Esports page per game (`/esports/{guild}/{cs2|dota-2}`, side panel link `esports`): `GetEsportsTeamPageQuery` reads the followed teams and, through `IEsportsTeamHistory` (`PandaScoreTeamHistory`), the chosen team's last 10 finished series, its running and coming series and its tournaments (PandaScore tournament lists filtered by `teams`, plus the tournaments of its coming series). CS2 map names and rounds come from `csgo/matches/{id}/games`, which needs PandaScore's historical plan; a 401/403 is remembered for 6 hours and the page shows series scores and map winners. The esports week moved from the game pages to this page (`_EsportsWeek`).
- Picture fields (`_ImagePicker`, group picture and CS2 map picture): a window to drop or choose a file, checked by extension and type (PNG, JPEG, WebP), then dragged and zoomed to a square area that is saved as WebP (or PNG) in the form's field. The server also checks the file name (`ImageNameAllowed`) besides the content. Without scripts the plain file field shows.
- Muted voice time: `ActivityTracker` counts time members spend muted or deafened (by themselves or a moderator) in `ActivityDaily.MutedSeconds` (migration `AddActivityMuted`); shown as a column on Activity and a tile on the Profile.
- Dota 2 cards keep the last 20 matches of every kind (`DotaProfile.Games`, one more OpenDota call per refresh) and list them with chips for ranked, unranked, Turbo and other games (CSS only).

## v0.1.23 personal watch list, group pictures and birthday messages

- Profile tab My watch list (`/profile/{guild}/watch`): a personal list stored in `WatchItems` with server 0 and a group id made from the Discord id (`PersonalWatchlist`), using the group watchlist commands; titles from the member's groups (filter by group and kind) can be added in one click, and own titles show which groups track them.
- Steam name and picture on the Profile via `ISteamDirectory.GetPersonasAsync` (GetPlayerSummaries, cached for an hour). Groups on the Profile show picture, description, tags and size.
- Group pictures (`GroupImages`, PNG/JPEG/WebP up to 2 MB) set by people who manage the group in its Settings; served at `/groups/{guild}/{group}/image`.
- Birthday messages: `BirthdayAlerts` (off, on the day, 1/3/7 days before) per member and server; `SendBirthdayAlertsJob` runs every 15 minutes, sends DMs from 9:00 server time, skips do-not-disturb and records sends in `BirthdayAlertsSent`. Migration `AddGroupImagesAndBirthdayAlerts`.
- Voice time and messages by day are separate charts (`_ActivityChart`) with grid lines, axis values, dates, total and daily average, on the Profile and Activity pages.

## v0.1.22 personal profile and voice time per channel

- Profile shows the member's own activity (`MemberChannelsAsync`, `MemberDaysAsync`; rank among members) and own settings: Steam accounts, stats sharing (`POST /profile/{guild}/stats`), do-not-disturb summary, groups, linked accounts, birthday. The server summary and admin settings list were removed.
- `ActivityChannelDaily` (migration `AddActivityChannelVoice`) holds time each voice channel had anyone in it, counted once; channel and server voice totals read it, member totals stay per person. Existing days are filled with the longest single member's time per channel. Tracking re-seeds voice sessions on `Connected` after a resumed connection.

## v0.1.21 profile, members page and birthdays

- Profile (`/profile/{guild}`): birthday form (`UserBirthdays`, migration `AddBirthdays`, year optional and private), links to own availability, games and linked accounts, a server/bot summary, and for administrators each main setting with an Edit link. Personal linked accounts moved to `/profile/{guild}/links` (`/links/{guild}` redirects); the side panel Linked accounts link opens the admin page.
- Members (`/members/{guild}`): Availability (the members board moved from `/availability?view=members`, which redirects), Games (members' lists grouped by game with Want/Can/Won't), Birthdays (upcoming, day and month only).
- Activity: messages from bots and webhooks are counted; cleanup reads each quiet channel's newest Discord message (Read Message History) before calling it inactive, also on delete.

## v0.1.20 activity stats and inactive cleanup

- `ActivityTracker` (hosted, `Activity:Track`, default on; adds the non-privileged GuildMessages intent) counts voice seconds and message counts per server, member, channel and UTC day in `ActivityDaily`; `ActivityGuilds` keeps when counting started (migration `AddActivity`). Open voice stretches are written every 5 minutes, on leave/move, on disconnect and on shutdown. Bots and the AFK channel aren't counted; thread messages count for the parent channel.
- Admin **Activity** tab (`/activity/{guild}`): Overview (totals, chart by day, top members and channels), Members and Channels tables (search, sort), and Cleanup for 14–180 idle days.
- Cleanup kicks members (`/activity/{guild}/kick`) or deletes channels (`/activity/{guild}/delete-channels`), at most 100 per request, re-checking each one server-side; bots, owner, administrators, newcomers, people in voice and rules/system/AFK/updates/widget/safety channels are skipped. Needs the Server Members Intent for the full member list, plus Kick Members / Manage Channels.

## v0.1.19 position shapes and picking spots on the map

- Fix: position areas were dropped when saving with the dashboard in Ukrainian or Russian (model binding read "0.42" with a decimal comma). `PositionArea` is now a polygon (3–64 `MapPoint`s) sent and stored as invariant text in `UtilityPositions.Shape` (migration `AddUtilityPositionShapes`); X–H stay as the box around it and older rectangles still load.
- Positions tab: tap to add dots, drag for a rectangle, Undo dot; with nothing open, a tap opens the position under it. The Lineups map draws SVG polygons with a chip per spot.
- Lineup forms (add, sort, edit): tap the map for where it lands and where it's thrown from; the smallest position shape holding the point fills the name (`shapeAt`), with pins and an arrow.

## v0.1.18 CS2 lineups on the map and the Positions tab

- Positions (`UtilityPosition`, migration `AddUtilityPositionAreas`): `UtilityPositions` gains `NameUk`, `NameRu`, an area (`X`, `Y`, `W`, `H` as parts of the map picture) and `Hidden` for built-in callouts a server removed. `UtilityMaps.Positions` merges built-in callouts with the server's rows. `SavePositionAsync` renames a position everywhere, lineups included; a renamed built-in callout is hidden under its old name.
- Map pictures: `UtilityMapImages` (one PNG, JPEG or WebP per map, up to 4 MB, type checked from the first bytes), uploaded by admins on the Positions tab and served at `/game-features/{guild}/cs2/utility/maps/{map}/image?v=` with a long private cache.
- Positions tab (`/game-features/{guild}/cs2/positions`): members add, rename, translate and draw positions (drag on the map; a tap opens a position); admins hide or remove them and upload pictures.
- Lineups tab: map-first view with side and grenade filters, landing spots on the map with counts, an arrow from the throwing spot's area, and spots without an area listed below. The add form picks a spot on the map or draws a landing area (`LandingX`–`LandingH`), saved for that position. Discord autocomplete shows names in the user's locale and matches all three names.

## v0.1.17 Phasmophobia maps redesign and configurable weekly esports post

- Phasmophobia Maps tab: picker grouped by size; a hero with facts (`.hm-map__facts`), fuse box note and tips beside the room plan; hiding spots and cursed possessions as picture grids (`.hm-shots`); open hiding spots per difficulty as wrapping boxes (`.hm-diffs`) instead of a table. Pictures open in an in-page viewer (`<dialog data-zoom-dialog>`, 1600 px wiki copies) with previous/next buttons and arrow keys; without scripts the link opens the picture.
- Weekly esports post: `GuildEsportsPreferences` gains `WeeklyHour`, `WeeklyChannelId`, `WeeklyCounterStrike` and `WeeklyDota2` (JSON, defaults 10, null, true, true). `WeeklyChannelFor` picks the weekly channel, else the game's channel, else the server's announcement channel; before, games without their own channel were skipped. `PostEsportsWeekNowCommand` (POST `/settings/{guild}/esports-week`) posts the current week at once and marks it posted.

## v0.1.15 CS2 utility library and Phasmophobia maps

- CS2 utility library (`/game-features/{guild}/cs2/utility`, `UtilityLibrary`, `SqliteUtilityStore`, tables `UtilityClips`, `UtilityPositions`, `UtilityChannels`): TikTok and Instagram lineup videos with map, side, grenade, landing and optional throwing spot. `ClipLinks` reads links and embed-fixer mirrors (kktiktok, ddinstagram, …) as the same video; one row per server and video. Links are checked before saving: a TikTok `vt.` link must redirect to a `/video/<id>`, an Instagram embed page must not show `EmbedBrokenMedia`; dead links are never saved, unanswered ones are kept. Full TikTok links can't be checked.
- Map channels: admins pick or create a channel per map. `UtilityChannelWatcher` adds links posted there for that map (reacts ✅); it needs the privileged Message Content intent (`Utility:WatchChannels`, on by default; set it to false where the Developer Portal switch is off). The scan reads those channels (up to 5,000 messages each) in the background. `/utility add`, `/utility find` and `/utility scan`; `map` defaults to the channel's map. Position names: built-in callouts per map plus names the server adds (autocomplete and `<datalist>` accept new ones). Videos play in the provider's own player (TikTok `player/v1`, Instagram `/embed/`).
- Phasmophobia maps (`maps.en/uk/ru.json`, `MapDatabase`): official hiding spots by room, open spots per difficulty, cursed possession spots and tips for 13 maps from the wiki, with wiki picture links (shown from the wiki's image server, not checked against the text). Fuse box rooms aren't in the text yet; the room plan is shown instead. `PhasmoPatches` reads the newest patch from Steam news (6 hours); admins see a warning while `PhasmoDataChecks` is older or has no game version.
- Fix: the evidence finder script stopped at the ghost results (they matched `[data-evidence]`), so difficulty, Reset and the first render didn't work since v0.1.14.

## v0.1.14 esports week, evidence finder redesign and calmer stats

- `GetEsportsWeekQuery` and the This week tab on Dota 2 and CS2 pages; `PostEsportsWeeksCommand` posts each game's week once on the server's week start day from 10:00.
- Phasmophobia evidence finder: coloured evidence tiles, difficulty pills, crossing out ghosts.
- Stats cards show the last successful load (`GameStatsCache.SucceededUtc`); failed refreshes are quiet on other members' cards. Wider pages on large screens.

## v0.1.13 play votes, Phasmophobia journal and page cache

- Play votes: `PollPurpose.Play` with `PlayVote` answers (Playing, Maybe, Not playing), stored as Purpose `play`. They reuse the buy vote's command (`CreateBuyVoteCommand` with `Purpose`), dashboard form (`purpose=play`), Discord card and buttons; nobody is counted from Steam. `/vote play` starts one.
- Phasmophobia: `.hm-journal` redefines the colour tokens as paper and ink (CSS only). The ghost list, finder and entries are wrapped in `<cache vary-by-culture>`; the data is embedded, so a new release (restart) is the only change. `phasmophobia.js` is now included on the page (it was missing). Static files requested with `?v=` get `Cache-Control: public, max-age=31536000, immutable`.

## v0.1.10 per-server cache, Live notices for free people and Phasmophobia

- Per-server cache (`Infrastructure/Caching`, `Microsoft.Extensions.Caching.Hybrid` 10.9.0, which matches the 10.0.11 packages): `CachedAccountLinkStore`, `CachedGuildGroupStore` and `CachedGuildSettingsStore` wrap the SQLite stores. Reads go through `GuildCache.GetAsync`; every write goes through `GuildCache.WriteAsync`, which raises the server's generation (part of every key) and removes its `guild:{id}` tag, so a read that started before a write is never served after it. Settings writes also clear the list of every server's settings. Entries last at most 10 minutes. Values are kept as instances (`Cached<T>` is `[ImmutableObject]`), so cached records must only be replaced with `with`. `CachedStoreTests` fails for a write method that doesn't clear the cache.
- Live notices (`LiveHandlers.ReachableAsync`): DM recipients and "also wants to play" names leave out members in do-not-disturb, and members with hours within `LiveRules.HoursAround` (12 h) of now who aren't inside one of them. Members without hours nearby still get notices. Live notices are no longer held for after do-not-disturb; the notifier's hold only catches do-not-disturb that starts in between.
- Game features: `GameFeatureInfo.Placeholder`; Phasmophobia (Steam 739630) has a Coming soon card and page without tabs.

## v0.1.9 vote types and whole matches

- Vote types: `Poll.Purpose` (Choice / Buy) is the type. The New vote tab has a type picker (`.hm-poll-types`, shown with CSS `:has()`; without it both templates show) and one form per type; both share `WhereAndWho` (group channel, or server channel and Everyone / Chosen people). Active and Results have type filter chips (`data-poll-filter`, dashboard.js).
- Buy votes outside groups: `CreateBuyVoteCommand` takes an optional `GroupId`, `Audience` and `Everyone`. For everyone, owners come from `IPlayerGameStore.ListOwnersAsync` and are counted only when `IGuildMemberGateway` says they are in the server; `SyncBuyVotesCommand` follows the same rules (group members, chosen people, or server members). Server boards offer `PollBoard.BuyGames`: games the viewer wants, earlier vote games and the server's group games. `/vote buy` starts one in Discord.
- Whole matches (`MatchDetail`, `MatchSide`, `MatchParticipant`; table `MatchDetails`, migration `20261208000100_AddMatchDetails`, pruned with matches): the recap job reads up to `MatchRecaps.DetailsPerRun` = 8 matches per run that the Stats tab shows, from STRATZ `match(id)` when `Stratz__ApiKey` is set, else OpenDota `matches/{id}`, and FACEIT `matches/{id}/stats` for CS2. Matches without public players are saved without players and not asked again. Members are matched by hero (Dota 2) or by side and K/D/A (CS2) in `MatchRecaps.Members`. Private profiles have no name. Discord recaps add the score, the mode and members' net worth and GPM.

## v0.1.8 buy votes, twink accounts and meta posts

- Buy votes in groups with four fixed answers; Steam owners are counted as Already have on creation and after imports. Up to five Steam accounts per person, with labels, a main account and per-account stats sharing. Dota 2 meta posts with hero emojis, lane or role blocks and STRATZ / Dota2ProTracker links.

## v0.1.7 hourly stats and ranked-only Dota 2 cards

- Shared cards refresh hourly within the OpenDota free budget (`FreeBackgroundCalls`); Refresh me reloads only your own cards. Dota 2 card numbers use ranked matchmaking only, and identical OpenDota/STRATZ requests in flight are shared.

## v0.1.6 menu order, weekly do not disturb, Load more and OpenDota timeouts

- Side panel order (`SideNavOrder`, cookie `hm_nav`, keys joined by dots because a comma splits a cookie): a Reorder switch shows up/down buttons (`POST /nav-order` without scripts) and dashboard.js adds drag and drop; links missing from the saved order keep their default place. The move buttons are icon-only with labels, an exception to the words-only button rule.
- Weekly day editor: each range posts `rangeType` (free / dnd) and `rangeKind` (definite / tentative); `DashboardController.RangeKinds` combines them (older pages that post only `rangeKind` still work). Certainty is hidden for do-not-disturb rows; "Add do not disturb" starts at 23:00.
- My games: `?page=N` shows the first N × 50 games (up to `MaxListed` = 500) with a Load more link; dashboard.js appends the next batch and updates the URL. Save posts only changed rows; the server accepts up to 500.
- OpenDota: 45-second timeout (`OpenDotaSeconds`); the card's calls run in parallel; recentMatches and peers are optional; Turbo is left out of averages.

## v0.1.5 group overview and Dota 2 stats

- Group Overview (`_GroupOverview`): next event with who's going (`EventRow.Going`) and the Events tab's answer buttons; today's free members from the availability board and Live "Playing now"; the latest game together and the last 7 days per game; top games by "Want to play" marks and open votes.
- Dota 2 cards (`DotaProfile.Recent`, `Roles`, `Peers`, `RankHistory`): OpenDota `recentMatches` (last 20: form, streak, K/D/A, GPM/XPM, solo vs party, ranked results) and `peers`; positions 1–5 from STRATZ `player.matches` (50 matches) when `Stratz__ApiKey` is set, else OpenDota lanes. The medal is saved once a day inside the cached card for 90 days (no migration) to show its change; the MMR estimate is ranked wins minus losses × 25. Group Stats tab: games with the group (14 days, from recaps), most games with, and Duos. `/games stats` gets a second Dota 2 line.
- Game features: game list (`/game-features/{guild}`, cards / table / list with search, view kept in a cookie) and a page per game (`/game-features/{guild}/{game}`) with tabs. The meta search runs on Search only; minimum pick rate filter (default 1%, migration `20261206000100_AddMetaMinPickRate` for posts) and a meta score explanation.

## v0.1.4 weekly summary and Game features

- Weekly summary (`WeeklyDigestRequests`, migration `20261205000100_AddWeeklyDigest`): "Last 7 days" on the Stats tab (games together, record, most played hero/map, best performer with 3+ games) and an organizer switch for a Monday 10:00 post of last week (`post-weekly-digests`, hourly, once per group and week).
- Game features page (`/game-features/{guild}`, migration `20261205000200_AddGameFeatures`): your stats with the same switch as Stats tabs, Refresh buttons (`RefreshMyStatsCommand`, `RefreshGroupStatsCommand`), and failure reasons stored with the card (`GameStatsCache.Reason`) and logged with UserId (and GuildId when started from a server page).
- Dota 2 meta: STRATZ search (`Stratz__ApiKey`; `heroStats.winDay`/`winWeek`, ranked All Pick, positions, rank brackets; current patch dated from OpenDota `constants/patch`; Wilson-score order; one cached request per filter for an hour). Without STRATZ: OpenDota `scenarios/laneRoles` by lane. Admins choose or create `#dota-meta`, Post now, and a daily / every-two-days / weekly schedule (`post-dota-meta`, hourly) with saved filters and 5–20 heroes per role.

## v0.1.3 games together

- Match recaps (`MatchRecapRequests`, migration `20261204000100_AddMatchRecaps`): `refresh-matches` (every 10 minutes) reads each sharing member's history at most every 30 minutes (OpenDota `recentMatches`; FACEIT `history` plus `matches/{id}/stats` for new matches), keeping matches 30 days in `PlayerMatches`.
- A match saved for two or more sharing members of a group is a recap: listed under "Recent games together" on the Stats tab (14 days) and, when the organizer turns it on (`RecapChannels`), posted once in the group's notification route (`DiscordRecapPublisher`), only for matches from the last day. Handled recaps are recorded in `GroupRecaps` even while posting is off.
- Turning stats sharing off also deletes the person's saved matches.

## v0.1.2 Dota 2 and CS2 stats

- Group **Stats** tab for groups whose games include Dota 2 (Steam 570) or CS2 (730): a card per member from OpenDota (medal, 30-day wins/losses, top heroes of 90 days) and FACEIT (level, Elo, matches, win rate, K/D, headshots, top maps), with OpenDota/Dotabuff/FACEIT/Leetify/Steam links. Plan and later phases: `docs/design/GAME_STATS_PLAN.md`.
- Opt-in per Discord account (`GameStatsSharing`, migration `20261203000100_AddGameStats`), off by default; turning it off deletes the cache (`GameStatsCache`). Sharing fetches at once; `refresh-game-stats` (every 10 minutes) refreshes cards older than 6 hours, 20 people per run. A failed lookup keeps the last good data.
- CS2 needs `Faceit__ApiKey`; `OpenDota__ApiKey` is optional. Discord: `/games stats [member]` and `/games share-stats`.

## v0.1.1 do not disturb in the schedule

- Weekly do-not-disturb is edited in the day editor: each range's kind is Definite, Tentative or Do not disturb (`rangeKind=dnd`). Saving splits the day into free hours (`SetWeeklyDayCommand`, this server) and do-not-disturb (`SetQuietDayCommand`, the Discord account, all servers). The week table draws do-not-disturb as a purple band with overnight carry-over; Clear and Copy to… include it. The separate weekly do-not-disturb card is gone.
- By date: "Your day" card with the picked date's free hours, do-not-disturb and accepted events (`AvailabilityPage.MyDay`). The do-not-disturb dates form hides Repeat through until "Repeat on the following days" is ticked and shows a live summary of every date and time range before saving.

## v0.0.15 My games fixes

- Steam pictures for games released from about 2025: their header only exists under a hashed path, so a failed fixed address (`header.jpg`) falls back to `/steam-art/{appId}`, which reads `header_image` from the store's `appdetails` once and caches it (`SteamArt`). Also used on Game news; pictures that failed before the script ran are caught too.
- Steam import also reads `GetRecentlyPlayedGames` and adds games the owned list omits (Steam leaves some played free games, such as Dota 2, out of `GetOwnedGames`). Same-name entries picked from the IGDB search become the Steam game on import, keeping their mark.
- IGDB search recognises a game's Steam store link by its address (IGDB moved website kinds from `category` to `type`), so Steam games picked from search keep their Steam App ID.

## v0.0.14 sign-in, My games and do not disturb

- **Sign-in** (`/login`, `DiscordProfileClaims`, migration `20261202000100_AddUserProfiles`): a sign-in page with "Keep me signed in" (persistent cookie, 30-day sliding expiry; unticked it ends with the browser). Discord OAuth uses `prompt=none`, so people who already allowed HappyMix skip the Authorize screen. Name, display name, avatar and the Discord-connected Steam account are saved in `UserProfiles`; the cookie copy is refreshed on each request when the saved profile is newer. `POST /account/sync` ("Sync with Discord") re-reads them without signing out.
- **My games**: Steam pictures (`cdn.akamai.steamstatic.com/.../header.jpg`, placeholder on error), sorting by mark / hours played / A–Z / recently played (`?sort=`), and one **Save changes** button (`POST /games/{guild}/marks`, `SetGamePreferencesCommand`) with Undo and an unsaved-changes warning.
- **Do not disturb** (`QuietRequests`, migration `20261202000200_AddDoNotDisturb`): weekly hours and dated ranges per Discord account (all servers), edited on the Availability page (`/availability/{guild}/dnd`). Personal messages wait in `HeldMessages` (event DMs in their own outbox via `DeferAsync`) and the `release-held-messages` job sends them each minute once do-not-disturb ends, after a relevance check: open request/suggestion/invitation, still a member, player still in the game, date not canceled or past. Repeats collapse by key; messages older than 7 days are dropped. Boards show a striped purple band; `/availability who` lists the hours with 🌙.

## v0.0.13 my games, Steam and Live

- **My games** (`/games/{guild}`, `PlayerGameRequests`, migration `20261130000100_AddPlayerGames`): a per-person list with Want / Can / Won't marks. Steam links by Steam OpenID sign-in (verified), the Discord `connections` scope (verified when Discord says so) or a pasted profile (unverified). Library import needs `Steam__ApiKey` and public Game details; re-importing keeps marks, unlinking removes only imported games.
- Group pages show members' marks on the group's games and "Popular with members"; vote suggestions rank games members want first (`PollSuggestion.Wanted`).
- **Live** (`LiveRequests`, migration `20261201000100_AddLiveActivity`): a group tab with who plays now and recent sessions. Members opt in per group to share and, separately, to get DMs; organizers can also post in the group's notification channel. Notices only for the group's games or games another member marked Want/Can, one per player, game and group every 2 hours; sessions are kept 14 days.
- Live sources: Discord "Playing" statuses when `Live__DiscordPresence=true` (also turn on Presence Intent on the Developer Portal Bot page first, or Discord refuses the connection), and Steam statuses every 2 minutes for verified Steam accounts when `Steam__ApiKey` is set.
- Discord parity: game news runs through MediatR commands; new `/games`, `/watch`, `/availability who`, `/event confirm all-dates`, `/event transfer`, `/group request-join|withdraw-request|suggest-game|open|tags` and `/game-news sources`; join requests and game suggestions arrive as DMs with Accept/Decline buttons.

## v0.0.12 vote tabs and series confirmation

- `_Polls` splits into Active, Start a vote and Results panels (`data-tabs` sub-tabs, ids `votes-<group|server>-<tab>`); `PollRedirect` sends people back to `#votes-…-active`, or `-new` after a failed start. Without scripts all three panels show with their headings.
- `ConfirmEventSeriesCommand` (POST `/events/{guild}/{event}/confirm-all`) confirms every pending upcoming date; each person who accepted one gets a single Confirmed message for their first newly confirmed date.
- Event date boxes show weekday, day and month; compact series rows show only the times, with status and count underneath. Side panel menus open beside the panel (`position: fixed`) so its scroll area no longer clips them.

## v0.0.11 dashboard redesign

- Squared, flat design: 2–4 px corners, no gradients or glows, IBM Plex Sans/Condensed/Mono (Latin and Cyrillic) from Google Fonts. Tokens in section 1 of `dashboard.css`; the redesign layer is section 35.
- Themes: **Night** (dark, warm charcoal) and **Sand** (light: sand page, oat panels, espresso side panel; no white). Section colors stay: Availability green, Events amber, Game news coral, Groups pink, Votes violet, Linked accounts blue, Settings and Logs slate; the layout puts `hm-sec-<section>` on `<body>`.
- The header and server tabs are replaced by a retractable side panel (`_DashboardLayout`): server switcher, sections, admin links, guide, theme, language, account and sign-out. Collapsed state is kept in `localStorage`; on phones it is a bar with a Menu button. Pages report their section through `SideNav` (`_ServerNav` does it for most pages).
- Group pages have a tab row (`data-group-tabs`); with scripts on, one `data-group-panel` shows at a time, chosen by the address hash, so existing `#section` redirects open the right tab. Availability and Members keep their server-side mode (`?tab=roster`).
- `DashboardIcons` is HappyMix's own icon set (24 px grid, square caps). Icons mark navigation, tabs, headings, cards and tags; buttons are words only apart from collapse, switch server, theme, language and sign-out. `DashboardDesignTests` checks icon names and that views use no emoji.

## v0.0.10 game news sources

- Each game news subscription chooses patch notes, Steam page announcements and/or press articles (`GameNews.Sources`, migration `20261129000100_AddGameNewsSources`; existing subscriptions keep patch notes and announcements). Newly ticked kinds start from that moment. Discord headings name patch notes or the press site.
- `PublishReleaseNotesJob` stops before calling Discord once every note of the current version is posted, and logs only when it posts.

## v0.0.9 admin Logs tab and open groups

- A Logs tab for each server's Discord administrators shows that server's entries; bot owners listed in `Logs:OwnerIds` can also include bot-wide entries. Filters: level, area (actions, Discord, scheduled, dashboard, integrations, system), period and text; entries expand to show source, details and errors; Live adds new entries every 10 seconds; filtered entries download as CSV (formula-safe).
- `DatabaseLoggerProvider` stores HappyMix entries from Information and framework entries from Warning in `AppLogs` (migration `20261128000100_AddAppLogs`) through a bounded in-memory queue and `DatabaseLogWriter` batches; `Logs:RetentionDays` (14) and `Logs:MaxEntries` (50,000) prune hourly. Tokens, keys, passwords and bearer values are masked; what people type isn't logged.
- `CommandLoggingBehavior` logs every command with server, user, outcome and duration (rejections as warnings with the error code); minute-by-minute background commands log at Debug. Discord commands, buttons, server joins/leaves, disconnects, vote posts and per-server publishing failures are logged with their server.
- Every vote posted to Discord is a native Discord poll (answers shortened to 55 characters). Title votes get a static Components V2 info card above the poll; votes for chosen members go into a private thread with just them (needs Create Private Threads and Send Messages in Threads; otherwise the vote stays on the dashboard and a warning is logged). The dashboard lists voters per option and shows ended votes in full for today and this week in the server time zone; the Votes tab defaults to everyone.
- Watchlist entries backed by catalog seasons only accept existing seasons and episodes (season picker with episode counts, server-side validation); **Finish series** marks the last episode watched.
- `System.Net.Http.HttpClient` console logging is raised to Warning so request URLs (which can carry API keys) are no longer printed.
- Groups can be open or invitation only (stored in the group JSON with pending join requests and game suggestions; no migration). Open groups appear for everyone under **Open to join**; their roster stays members-only. Requests go to the organizer, who approves or declines them on the group page (moderators can too); an existing invitation joins directly; closing a group drops pending requests. The organizer, requester and suggester get Discord DMs in the community language through `IGroupNotifier` (best effort).
- Members suggest games for the group; the organizer adds or dismisses each suggestion. Join and suggestion actions are dashboard-only for now.
- Games and game votes search IGDB when `Twitch:ClientId` and `Twitch:ClientSecret` are set (otherwise Steam), so non-Steam titles such as League of Legends or Fortnite keep their platforms, cover and official site. A result that is also on Steam is stored as a Steam game so Steam news keeps working. Epic Games Store, GOG and IGDB links are recognised in votes.

## v0.0.8 Discord polls and title cards

- Plain votes (no catalog-backed options, every answer at most 55 characters, for a group or everyone) are posted as native Discord polls (duration rounded up to whole hours, max 768). Votes cast in Discord are copied live from `PollVoteAdded`/`PollVoteRemoved` gateway events (intent `GuildMessagePolls`, not privileged) and resynced every minute and when the poll ends; ending a vote early ends the Discord poll. Dashboard voting on these polls links to Discord instead.
- Votes with catalog titles, or for chosen members, are posted with Discord's component layout (Components V2): one section per option with a poster thumbnail, linked title, preset details, watch progress and vote bar, a vote menu, and the winner with a large poster once voting ends, kept within Discord's 40-component limit. Older embed messages fall back to embeds when Discord refuses the conversion.
- Discord.Net is 3.20.2. Catalog parsing treats null numbers as unknown and skips single bad search entries instead of failing the whole search.

## v0.0.7 votes in Discord, media details and watchlists

- Votes with a channel are posted as a Discord message: a summary embed with vote bars, a card per catalog-backed option (poster, year, genres, rating, seasons/episodes or running time, watchlist progress), a select menu to vote and a button to take the vote back. The message updates after every vote (Discord or dashboard) and shows the winner once voting ends; `PublishPollsJob` catches up every minute. Group votes use the group's notification channel when notifications are on; server votes use the channel chosen in the form or the channel of `/vote create`.
- `IMediaCatalog` (Infrastructure `MediaCatalog`) looks titles up in the Steam store, TVmaze (series, IMDb lookups), AniList (anime; MyAnimeList links by id) and, with `Media__TmdbApiKey`, TMDB (films). Lookups are best effort with a 6-second HTTP timeout (4 seconds while creating a vote) and cached for 7 days in `MediaCache`. Only the typed search text and link ids are sent to these services.
- Groups tagged series, films or anime have a watchlist (`WatchItems`): status, next season/episode (rolling over by catalog season lengths), and a resume position for unfinished episodes or films. The organizer and moderators edit it; members see it. Migration `20261126000100_AddDiscordVotesAndWatchlist` adds the tables and columns.

## v0.0.6 group tags and votes

- Groups have up to 8 tags (Settings section). Built-in `games`, `series`, `films` and `anime` decide vote suggestions; other tags are labels. Tables `GroupTags`, `Polls`, `PollOptions`, `PollAudience` and `PollVotes` come from migration `20261125000100_AddGroupTagsAndPolls`.
- Group votes are open to members who can see the roster. Server votes (Votes tab) go to chosen members (2–100 including the creator) or everyone on the server and are listed only to them.
- Options are titles or Steam/IMDb/MyAnimeList/AniList links; Steam and MyAnimeList slugs fill in titles, IMDb links need a title. Suggestions combine the group's games (games tag) with options from the last 30 votes, least recently won first.
- Votes close at the chosen time (1 hour to 1 week) or earlier by their creator or the group's organizer/moderators. Winners are the most-voted option, ties going to the first listed.

## v0.0.5 event invitations and canceled events

- Repeating events send each invitee one invitation (for the next date inside the three-day window) with **Accept all dates** / **Decline all dates**. A series decline is stored (`EventInvitees.SeriesDeclinedUtc`, migration `20261124000100_AddSeriesDecline`) and stops further invitations; accepting the series again clears earlier per-date declines of future dates. Single dates can still be skipped on the event page. One-off events keep per-date invitations.
- Canceled events and dates are hidden from event, group and availability lists immediately and permanently deleted `EventRules.CanceledRetention` (15 minutes) after cancellation, once no messages for them are waiting. A canceled series is deleted with all its dates, answers, messages and its event notification route. Earlier cancellations are cleaned up on the first run.

## v0.0.4 quality-of-life updates

- **Community defaults.** `CommunityDefaults` in configuration sets the starting language and Twitch preferences for servers that haven't chosen their own. The built-in values target Ukrainian users: notifications in Ukrainian, stream language `uk`, country tags `Ukraine,UA,Україна` and tags `Ukrainian,Українська,УкраїнськоюМовою`. Saved choices are never replaced; settings saved by v0.0.2/v0.0.3 keep their explicit language.
- **Match posts per channel.** Titles, footers, schedule labels and stream lines now use each game's language, so a shared channel never mixes English headings into Ukrainian posts. An empty day posts one note per language, naming only the games routed to that channel. Discovered broadcasts now appear on their own line (the v0.0.2 discovery setting was saved but not yet used in posts).
- **Settings page.** "Where match posts go" lists each channel with its games and languages, warns about mixed languages or a channel named for the other game (for example `#cs2-tournaments` receiving Dota 2), and offers a one-click own channel. Language can follow the community default; live broadcast options open only when enabled, can follow the community lists, and ranking criteria are ticked and ordered instead of typed.
- **Optional command options.** `/settings broadcasts` and `/notify set` change only the options supplied. In list options `-` clears a list and `default` returns to the community lists; `/settings broadcasts` with only a game shows the current values. `/notify` targets come from autocomplete instead of pasted IDs.
- **Group and event channels.** Notification pages show where settings come from (own, group, not set up) with a message preview. Routes gain a per-route reminder lead time and an opt-in for updates when events are scheduled, dates are confirmed or canceled, or a series is canceled (changes from the last six hours only, each posted once). Created channels are named after the group or event, reminders show the start time, attendee count and a dashboard link, and footers carry a short reference instead of the internal delivery key. Migration `20261123000100_AddNotificationRouteOptions` adds the columns; existing routes stay reminder-only.

## v0.0.2 notification workflows

- In each game's settings, choose an existing announcement channel or create one. `/settings create-channel` provides the same action.
- CS2 and Dota 2 notification languages are independent. `/settings broadcasts` configures language and optional live match discovery. Language, country tags, other tags and viewer count can be enabled by including them in the priority list. Values within each preference list are ordered. Country tags are broadcaster-supplied, not geolocation.
- Twitch discovery examines at most `Twitch:DiscoveryMaxPages` pages of 100 live streams (default 10) and returns up to `Twitch:DiscoveryMaxResults` links (default 5). Discovery is best effort: both teams must be identifiable in the title. Chosen streamers are checked separately. Credentials remain required.
- Accept a recurring event once to join its future dates. A dated decline/withdrawal overrides only that date. Earlier date-specific responses remain explicit overrides. Organizers still confirm each occurrence separately.
- Group and event detail pages link to **Channel notifications**. Choose/create a channel, enable reminders, and select a language. Event settings override group defaults; select inheritance to reset them. `/notify set` and `/notify show` expose the same configuration to organizers and administrators.
- Confirmed-event reminders run every minute, `EventNotifications:ReminderMinutes` before start (default 15), with a five-minute late recovery window. Mentions include accepted participants and the organizer only when absent from all guild voice channels. Linked alternate accounts count as voice presence. Delivery receipts persist across restarts; footer markers recover recent sends if a crash occurs before recording the receipt. This is not a guarantee of exactly-once Discord delivery.
- All newly created text channels use **Bot Notifications**. Existing channels retain their location. The bot needs Manage Channels to create them and View Channel, Send Messages, and Embed Links to post. Voice-state gateway intent is enabled; this does not require the privileged member intent.

API references: [Steam news pagination](https://partner.steamgames.com/doc/webapi/ISteamNews), [Twitch stream metadata](https://dev.twitch.tv/docs/api/reference/streams).
