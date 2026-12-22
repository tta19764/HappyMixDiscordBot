# Dashboard migration: ASP.NET Core Web API + React SPA

Status: phases 1 (foundation, Home), 2 (Plan) and 3 (Groups) are built and wait for review, 2026-12-22. Phase 4 (Settings) and the admin section are built and wait for review too: server settings, sounds, the voice test and members’ own choices at `/app/servers/{id}/settings`; everything kept about one member at `settings/members/{memberId}`; Activity with its clean-up, Membership, Linked accounts and Logs; and for the bot’s owner `developer`, with jobs (their intervals change while the bot runs), queues, limits and the settings of the whole bot. Pressing a member’s name opens their mini profile; everyone chooses what their own shows, its color and its background picture (press your own name at the bottom left > Change). Of phase 5 the profile is built: one’s own page at `me` (activity, birthday and its messages, watchlist, linked accounts) and everyone’s at `people/{memberId}`; the other account still approves a link on the old page, since it may not have the new site. Members (`people`, each card with the most played game, ranks and the last 30 days, with when everyone is free, also under Availability, the games they want to play and birthdays) and the Leaderboard (`leaderboard`) are built too, and so are My games (`my-games`: the list with marks, what one plays, game accounts, own stats) and the Inventory (`inventory`: value over time, all items and a tab for each game with its own filters, price alerts, the server board, checks and what is read next; someone who shares theirs is at `people/{memberId}/inventory`), and the Soundpad (`soundpad`: where the bot is and what plays, sounds with search and a free listen in the browser, who played what, the rules), and the Coins (`coins`: balance, history and appeals, roles to rent, bets, the leaderboard, penalties), with looks to rent (`looks`, see COIN_LOOKS_PLAN.md). Of phase 6 the Clips are built (`clips`: everyone’s, the server’s favourites, one’s own and one’s own favourites, with games, people and dates; `?clip=` opens one large). Esports (`esports/{game}`: the week with bets, each followed team’s results, maps and where it stands now, its group’s table or its playoffs, and every tournament of the followed teams with its groups and whole bracket, those teams highlighted) and Game news (`news`: the latest posts of the games, and which games are posted to Discord) are built too. The pages of the games (`games`) are built as well: Dota 2 (everyone’s stats, the hero meta by role and rank, its posts for administrators), Counter-Strike 2 (stats, grenade lineups by map, the map positions drawn on its picture, and map channels for administrators), League of Legends (stats, champion mastery), and Phasmophobia (find the ghost by evidence, all ghosts, maps). Signing in with Steam and reading Discord again still go through the old addresses and come back. Groups have a square main picture and a wide background. The last pages are built too: Help (what each page is for, and the Discord commands), approving a link between accounts, and an event’s own channel; the sign-in page stays on the server and is redrawn. Of the new server settings these are not made yet: the newcomer queue, activity tracking, channel watching and the clean-up time of cancelled events. Turning whole features on or off is put aside for now (2026-12-22). Approved Groups screens: [groups-screens.html](groups-screens.html). Every old address has a replacement: [SPA_ROUTES.md](SPA_ROUTES.md). What is left is phase 8, after the review.

## What we have now

- One process: Discord bot, jobs and a Razor dashboard with a single partial `DashboardController`.
- About 190 routes, 108 view files, 3,900 lines of CSS, 3,000 lines of JavaScript.
- About 3,300 texts in each of English, Ukrainian and Russian.
- Business logic is mostly in `HappyMix.Application` behind MediatR, so it stays. Some page logic (Home, Activity, Settings) sits in the controller and has to move.

## Target

| Part | Decision |
| --- | --- |
| `src/HappyMix.Api` (new) | JSON endpoints under `/api/v1`, request/response types, OpenAPI. No HTML. |
| `src/HappyMix.Web` (new) | React SPA. Talks only to the API. |
| `src/HappyMix.Bot` | Discord, jobs, and the host that runs the API and serves the built SPA. |
| Application, Domain, Infrastructure | Stay; page logic from the controller moves into Application. |

**Still one process and one container.** The API needs the live Discord connection (members, voice, soundpad), and SQLite and the server setup stay simple. The code is split, so a separate API process remains possible later.

Rules for the API:

- Discord IDs are sent as strings: JavaScript numbers lose digits on them.
- Discord sign-in and the secure cookie stay. The API answers 401/403 instead of redirecting; writes need an antiforgery header. No tokens in the browser.
- Every endpoint checks membership/admin rights itself; hiding a button is not protection.
- Errors use ProblemDetails with field errors, so forms can show them next to the field.
- Live updates keep the current server-sent events; SignalR is not needed. Each phase adds the missing topics for its pages (groups, coins, soundpad). SignalR only when a page has to send many small messages both ways, like a shared watch room.

## Tools

npm versions checked on 2026-12-22.

| Need | Choice |
| --- | --- |
| Backend | .NET 10 LTS (current), built-in OpenAPI. Moving to .NET 11 is not part of this work. |
| UI | React 19.3, TypeScript 7.1, Vite 8.4 |
| Pages and data | TanStack Router 1.171, TanStack Query 5.108 |
| API client | Generated from OpenAPI with `@hey-api/openapi-ts` 0.99 |
| Styling and components | Tailwind CSS 4.3, shadcn/ui on Base UI 1.10, Lucide icons |
| Animation | Motion 15, plus CSS view transitions |
| Forms | React Hook Form 7.94, Zod 4.6 |
| Charts, drag, search, toasts | Recharts 3.11, dnd-kit, cmdk, Sonner |
| Languages | i18next 27; texts converted from the current `.resx` files by a script |
| Quality | Biome 2.6, Vitest 5.1, Playwright 1.66 against the existing Preview mode |

The client generator doesn't run on TypeScript 7 yet, so it has its own small package with TypeScript 6 in `src/HappyMix.Web/tools/api-client` (`npm run api`). The site itself uses TypeScript 7.

## Design

Keep: Night and Sand themes (plus popular editor themes to choose from: Dracula, One Dark, Tokyo Night, Catppuccin, Nord, Gruvbox, Monokai, GitHub Light, Solarized Light), warm neutral colours, IBM Plex Sans (headings too: the condensed font has no Cyrillic in Figma), flat surfaces.

Change:

1. **Fewer menu choices.** Today admins see 22 links. New menu, with pages inside each area as tabs:

   | Area | Contains |
   | --- | --- |
   | Home | What needs me now: invitations, open votes, next event, who is in voice |
   | Plan | Events, Votes, Availability |
   | Groups | Groups and their tabs |
   | Games | Game features, Esports, News, Clips |
   | Server | Members, Leaderboard, Coins, Soundpad |
   | Me | Profile, My games, Inventory |
   | Admin | Settings, Activity, Newcomers, Linked accounts, Logs, Developer |

2. **Search everything with Ctrl+K**: pages, groups, members, settings and actions such as "New event".
3. **Pinned pages** replace reordering the whole menu.
4. **Phone:** a bottom bar with Home, Plan, Groups, Games and More.
5. **Side sheets** for quick edits, so people don't lose their place. Long forms become short steps.
6. **Instant answers:** votes, RSVPs and favourites change at once and roll back on an error. Harmless actions offer Undo; only destructive ones ask first.
7. **Useful empty, loading and error states** that say what to do next.

Animation: 120–250 ms, only to explain a change (tab indicator, cards entering or reordering, vote bars growing, sheets, page transitions). It respects the system "reduce motion" setting, and nothing waits for an animation.

### Home

Blocks in order: About you (coins, Steam items' value, and Dota 2, CS2 and LoL for members who have them), Needs your answer, Happening now (slider), Next up, Your groups, This week (leaders), In voice now, Soundpad (most played sounds, played through the bot), Free tonight, Fresh clips (slider).

- **Edit Home** lets each member hide and reorder blocks, and turn off single tiles of About you. Admins set the default for the server. A block with nothing to show, or whose feature is off, hides itself.
- **Sliders** move one card every 6 seconds, on by default; a switch in Edit Home turns that off. They wait while pointed at or used with the keyboard, have a stop button, and stay still with reduced motion. They also work with arrows, swipe, scroll and keyboard, and the next card peeks in. Built with plain CSS scroll snapping.
- Blocks load separately, so a slow source (clips, stats) doesn't hold up the page.

### Plan

Approved screens: [plan-screens.html](plan-screens.html).

- **Events:** the coming week on top, then a list by day; answers are given in the list. A new event takes three steps: who, when (with who is free each hour), what. The organizer confirms, hands over or cancels on the event's page.
- **Votes:** one click votes, a second one takes it back. A side sheet starts a vote.
- **Availability:** the usual week, single dates of the next 7 days, and everyone's hours. Hours are painted with a mouse; the pencil opens a sheet with exact times, which is also how it works on a phone. New: one date can differ from the usual week without changing it.
- A copy button next to the pencil puts a day's hours on other days. "I work while in voice" shows the same hours of several days as one row; hours of a day that overlap become one range.
- The voice map sits under the usual week. Other members see it only once the weeks look alike, as before; administrators pick any member there. Under Everyone, each row has a button for it.

### Groups

Approved screens: [groups-screens.html](groups-screens.html).

- **List:** my groups, open ones and all, with search. Invitations are answered there.
- **A group:** Overview, Plan, Members, Games, Watchlist (groups that watch things), Stats (groups with Dota 2, CS2 or LoL) and Notifications. Old addresses with a section lead to the matching tab.
- **Stats:** cards or a sortable table for the members who share, picks and pairs, and games together that open to the whole scoreboard. 30 days of data; 7 days is counted from the same games.
- **Notifications:** what HappyMix sends to me, and what it posts in the group's channel. Private event reminders and private messages about new votes are new and off until someone turns them on.
- **Settings:** a page of its own for whoever manages the group, with one Save for everything. The picture is cut in the browser and only the chosen part is sent. Closing asks for the group's name.

### Icons

Our own icons stay and become React components, moved by CSS. Each has one short hover movement (about 450 ms) that fits its meaning: the bell rings, vote bars grow, the flag waves, the coin turns. They play once on hover or keyboard focus, on menu items and cards when the whole item is hovered, never in a loop, and not at all with "reduce motion".

### Figma

Each phase starts in Figma: I draw its main screens, you review them, and coding starts after your OK. One file, "HappyMix dashboard":

- **Foundations:** colours for Night and Sand, type, spacing, icons.
- **Components:** buttons, cards, menu, forms, setting row, tables, with their states.
- **One page per phase:** desktop and phone screens, with notes on what animates.

Leave comments in Figma or tell me in chat. Figma settles layout and look; animations are judged in the working preview. After approval the code is the final reference, and Figma is updated only for larger changes.

Needs the Figma plugin and your Figma sign-in. Figma's documentation says a Full seat is needed to write outside your drafts (a Dev seat can write only to drafts), and a View seat gets only 20 reads a month. Writing is free during its beta and will become paid later.

If Figma is unavailable, I show the same screens as a clickable page instead.

## Settings

One Settings centre with search, split by feature instead of by technical source. Each setting shows:

- a plain name and one sentence on what members will notice;
- its default, a "Changed" mark and Reset;
- a preview where it helps (for example the Discord message, or "10 coins/hour = 40 coins for a 4-hour evening");
- units and allowed range, and options that stay disabled with a reason until their parent is on.

A bar shows unsaved changes before saving. Changes go to Logs with old and new values.

Settings are described once on the server, in `ServerSettings.cs` (type, default, range, group); the page and validation both use that description. Defaults equal today's values, so nothing changes until an admin edits it.

Who can change what:

| Level | Settings |
| --- | --- |
| Server admin, already exist | Channels, time zone, esports, coins and shop, soundpad, membership, meta posts |
| Server admin, new | Turn whole features on or off (put aside for now); newcomer queue; activity tracking; clip and utility channel watching; leaderboard minimum matches (5 week / 10 all time), top games (10) and title hour (23:00); birthday hour (09:00); invite lead (3 days); invitee limit (50); cancelled event clean-up (15 min); appeal period (7 days) and vote time (24 h); clip repost gap (10 min) and missed checks before hiding (2); linked account limit (5) |
| Bot owner only | Log retention (14 days / 50,000 rows), default reminder, community defaults, release posts, job intervals within safe limits |
| Not on the site | Tokens and API keys (the page only shows "connected" or "missing"), database path, proxy, Discord and provider hard limits |

Discord presence needs a privileged Discord permission and a restart, so the site shows its state but does not switch it.

## Order of work

**All phases are built (2026-12-22, v0.3.1).** The site is at `/app`, the MVC pages are removed, and their addresses lead to the new pages. While pages were moving, a `Dashboard__NewSite` switch chose who saw the new site; it went away with the old one. Each phase is its own `feature/...` branch, ends with a working preview and screenshots, and **stops for your review**.

| # | Phase | You check | Output tokens | My time |
| --- | --- | --- | --- | --- |
| 0 | **Figma**: foundations, main components, menu, Home and one settings page | Overall direction, before any code | 30–50k | 15–30 min |
| 1 | Foundation: both projects, sign-in, API client, languages, themes, menu, Ctrl+K, **Home** | Look, menu, animations | 60–90k | 25–45 min |
| 2 | **Plan**: Events, Votes, Availability | Forms, calendar, phone use | 90–130k | 35–60 min |
| 3 | **Groups**: list, all group tabs, watchlists, stats | Tabs and dense pages | 80–120k | 30–55 min |
| 4 | **Settings centre**: existing settings, then new ones | Is each setting clear to an admin? | 80–120k | 35–60 min |
| 5 | **Server** and **Me**: Members, Leaderboard, Coins, Soundpad, Profile, My games, Inventory | Tables, filters, item browser | 100–150k | 40–70 min |
| 6 | **Games**: features, Dota 2, CS2 maps, LoL, Phasmophobia, Esports, News, Clips | Maps, bracket, evidence finder | 110–160k | 45–75 min |
| 7 | **Rest of Admin**: Activity, Newcomers, Links, Logs, Developer | Destructive actions | 50–70k | 20–35 min |
| 8 | **Switch over**: SPA takes the old addresses, Razor/CSS/JS removed, full checks, docs | Final walkthrough | 30–50k | 20–35 min |

Phases 2–7 also start with Figma screens: about 10–20k tokens and 5–10 minutes more for each.

Total: about 690k–1.06M output tokens and 5–9 hours of my working time, without your review time. These are rough figures based on the amount of code to replace.

Settings come fourth so later pages can use the new switches. Phase 5 or 6 can be split in two if it runs large.

## Usage limits

At the time of writing: 8% of the 5-hour limit, 11% of the weekly limit, no extra usage enabled.

Tokens can't be converted into limit percentages reliably in advance: re-reading context counts too. So:

- I note both percentages at the start and end of each phase. Phase 1 gives the real cost and I re-estimate the rest from it.
- I pause at a working, committed point if the 5-hour limit reaches 70%, or if a phase uses over 15% of the weekly limit.
- One fresh session per phase, with this file as the brief, keeps re-reading cheap.
- No parallel agents unless you ask.
- Expect the work to span several 5-hour windows, and possibly more than one week.

## Checks in every phase

- .NET build and tests; type check, lint and frontend tests; Playwright for the main flow.
- Preview on desktop and phone, both themes, all three languages, keyboard and reduced motion.
- Permission tests for new endpoints: outsider, member, admin, owner.
- Release notes, feature guide and roadmap updated when a phase is released.

CI gets a Node job and Docker a Node build stage; Node is not needed in the final image. The server deployment stays the same.

## Main risks

| Risk | Answer |
| --- | --- |
| Links already posted in Discord break | Old addresses keep working after the switch-over, with tests for them |
| A feature gets lost | Route checklist made in phase 1; Razor pages are deleted only in phase 8 |
| Two sites to maintain meanwhile | Freeze new features on old pages; fix only bugs there |
| Texts drift apart | `.resx` stays the source until phase 8; the script regenerates the SPA texts |
| New settings change behaviour | Defaults equal current values; database changes only add |
| Rollback | Redeploy the previous image; the database changes only add |
