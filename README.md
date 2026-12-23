# HappyMix Discord Bot

HappyMix is a Discord bot with a web dashboard for a gaming community: it helps friends find time to play, organize
groups and events, vote on what to play or watch, follow esports, compare game stats and see what their Steam items
are worth. Everything works in English, Ukrainian and Russian.

Built with .NET 10, Discord.Net, ASP.NET Core, React, SQLite and Clean Architecture. Current version: **v0.3.3**
(December 23, 2026).

- **See what's in each release:** [release history](docs/CHANGELOG.md)
- **See the plan and progress:** [roadmap](docs/ROADMAP.md) and the [offline progress dashboard](docs/progress.html)
- **Try the dashboard on your computer without Discord:** [preview](#preview-without-discord)
- **All documents:** [docs index](docs/README.md)

## What HappyMix does

| Area | What members get |
| --- | --- |
| **Home** | One page per server that each member arranges: coins, Steam value and game stats, what waits for an answer, the next event, groups, who is free and who is in voice. Ctrl+K finds any page, group, member or setting. |
| **Availability** | Say when you can play (today, by date or every week, with time zones and overnight hours) and mark do-not-disturb. Group boards show who is free; a voice heat map suggests good hours. |
| **Groups and events** | Invite-only or open groups with pictures, rosters, a Live tab of who is playing, stats and an overview. One-off and recurring events with invitations, confirmations, reminders and Discord notices. |
| **Votes** | "Pick an option", "Will you buy?" and "Will you play?" votes for a group, the server or chosen people, from the dashboard or Discord, with native Discord polls and results. |
| **Watching** | Group and personal watch lists for series, films and anime with episode progress and new-episode notices. |
| **Games** | My games with Steam import and Want / Can / Won't marks, one play timeline from Steam and Discord, game news channels from Steam, and the top games of the server. |
| **Stats** | Opt-in Dota 2, CS2 and League of Legends cards, games members played together, weekly summaries, a leaderboard and weekly titles. |
| **Steam inventory** | CS2 and Dota 2 item value in USD, EUR or UAH, a daily value chart, a per-game item search with the Steam Market's filters, CS2 items at Steam or CSFloat prices, price alerts by DM and the queue of prices being refreshed. |
| **Calendar** | Ukrainian and international celebrations with a short explanation, members' birthdays and vacations by month. Members add celebrations and their own vacations; administrators turn celebrations on and off. |
| **Roles and rights** | Administrators see who may do what in Discord and change it: roles that follow ready sets of rights or are only for show, with animated looks, the exact rights of one member, and advice about risky, repeated and unused roles. Profiles, mini profiles and the Members page show only the roles that say something about a person. |
| **Parcels** | Nova Poshta parcels by tracking number, checked every half an hour, with a DM and a bell notice when one moves, arrives or has a problem. Route details show every step of the way, past and expected. A phone adds what is inside and what to pay; the member's own API key finds new parcels by itself. Phones and keys are stored encrypted, and only the member sees the page. |
| **Game pages** | Dota 2 meta builds, League of Legends mastery, a CS2 utility (grenade lineup) library with map positions, and a Phasmophobia evidence finder and maps. |
| **Esports** | Followed Dota 2 and CS2 teams: schedules, reminders, live and result posts with Twitch links, a weekly post, group stages, playoffs and team pages. |
| **Coins** | Earn coins for activity and weekly titles, rent roles, picture frames, badges, name colors and card effects, earn looks by titles and activity, bet on esports series (coefficients from members' bets or from bookmakers through OddsLink), penalties with appeals decided by vote, and a coin leaderboard. |
| **Soundpad** | Call the bot into your voice channel and play short sounds paid with coins, from the dashboard or `/soundpad`; admins upload the sounds and set prices, limits and who may use it. |
| **Members and admin** | Profiles with birthdays, member cards and mini profiles with a background of one's own or one the administrators added, a join queue with temporary members, regulars, activity stats with cleanup, logs, clips from Outplayed, and a developer page for the bot's owners. |

The dashboard's Help page (also linked from `/help`) explains each area to members in all three languages.

## Quick start

### Preview without Discord

To try dashboard changes without a bot token or touching any real server, run the offline preview:

```powershell
.\tools\preview.ps1 -Reset
```

It starts the bot in the `Preview` environment (`appsettings.Preview.json`, also the `Preview` launch profile) at
http://localhost:5190/preview. A pretend Discord server with 12 sample members and a pretend PandaScore run inside
the process, data goes to `data/preview.db` (filled with sample groups, events, watchlists, activity and coins on
first start), and `/preview` lets you sign in as any sample member and shows every message and DM the bot sent.
The script also builds the dashboard (`src/HappyMix.Web`, needs Node 24), served at `/app`; `npm run dev`
in that folder reloads it while you edit. `-Reset` starts from fresh sample data, `-NoBuild` skips the builds. The browser tests use databases of their own (`data/e2e-*.db`). `Development` settings and real tokens are not
loaded, and `Preview:Enabled` is refused in any other environment.

### Run locally

The `HappyMix.Bot` Rider configuration and default `dotnet run` launch profile set
`DOTNET_ENVIRONMENT=Development`, which loads `src/HappyMix.Bot/appsettings.Development.json`
on top of `appsettings.json`. Add your local configuration to that ignored file;
environment variables override values from both files.

Create a bot in the Discord Developer Portal, then provide its token through configuration:

```powershell
$env:Discord__Token = "your-bot-token"
$env:Discord__AnnouncementChannelId = "your-channel-id"
$env:PandaScore__Token = "your-pandascore-token"
dotnet run --project src/HappyMix.Bot
```

The bot registers a global `/ping` slash command after connecting. Global command changes can take time to propagate in Discord.

Never commit the bot token. For local development, environment variables or .NET user secrets are recommended.

### Run with Docker

Production runs on an Oracle Always Free VM, deployed by GitHub Actions when a version tag is pushed. Follow
[the first-run deployment runbook](docs/DEPLOYMENT_RUNBOOK.md); the background and choices are in
[the Oracle CI/CD plan](docs/ORACLE_CICD_PLAN.md). Deployments remain
disabled until the repository variable `ENABLE_PRODUCTION_DEPLOYMENT` is set to `true`.

For development, use the `HappyMix.Bot Docker (Development)` Rider configuration or run:

```powershell
docker compose -f compose.development.yaml up --build
```

This sets `DOTNET_ENVIRONMENT=Development` and mounts
`src/HappyMix.Bot/appsettings.Development.json` read-only into the container.
The file must exist before starting. Development settings are excluded from published output
and the Docker build context.

Compose mounts the `happymix-data` named volume at `/app/data`. The image creates
that directory with ownership for its non-root `app` user. Normal container
recreation preserves the database; `docker compose down -v` deletes the volume and
its history. For a bind mount, grant the runtime user write access to the directory.

Build the production image from the repository root:

```powershell
docker build --tag happymix-bot .
```

Provide the Discord token, announcement channel, and PandaScore token when the container starts:

```powershell
docker run --rm --name happymix-bot `
  --mount source=happymix-data,target=/app/data `
  --env Discord__Token="your-bot-token" `
  --env Discord__AnnouncementChannelId="your-channel-id" `
  --env PandaScore__Token="your-pandascore-token" `
  happymix-bot
```

## Setting up a server

### Web dashboard and sign-in

The dashboard runs in the bot container with the same SQLite volume.
Both Compose configurations publish port 8080 on host loopback. The dashboard
is disabled until configured.

Set these values in the production bot environment file (or the local development
configuration, with the secret kept out of source control):

```dotenv
Dashboard__Enabled=true
Dashboard__ClientId=your-discord-application-id
Dashboard__ClientSecret=your-discord-oauth-client-secret
Dashboard__PublicUrl=https://happymix.example.com
Dashboard__TrustedProxy=172.18.0.1
```

Use the actual IP of the reverse proxy as seen by Kestrel. The IP above is an
example. Terminate HTTPS at the proxy, forward requests to host loopback port
8080, preserve the public Host header, and set X-Forwarded-Proto to https.
Register the exact redirect URI https://happymix.example.com/signin-discord in
the Discord application's OAuth2 settings. The bot token is separate from the
OAuth client secret.

Recreate the Compose service after updating its environment. Open the HTTPS URL
or use /availability dashboard in Discord. For local OAuth testing, register
http://localhost:8080/signin-discord and open http://localhost:8080 directly.

The dashboard is at `/app`; `/` and the addresses pages had before v0.3.1 lead there.
`Dashboard__OwnerIds__0` names the bot's owner, who also sees the bot's own settings,
bot-wide logs and the Developer page.

After signing in, choose **Admin → Settings** in the menu. The same
Discord Administrator permission required by /settings is checked for both
viewing and saving. Changes affect that server's saved settings immediately.
Bot credentials and deployment defaults remain in the host configuration.

### Server settings

Discord server administrators can manage these SQLite-backed settings with `/settings`.

| Command | Behavior |
| --- | --- |
| `/settings channel` | Choose the default esports channel or set an override for CS2 or Dota 2 with the optional `game` argument. Select a game and leave the channel blank to clear its override. The bot needs View Channel, Send Messages, and Embed Links permissions. |
| `/settings timezone` | Choose the time zone that defines the daily esports schedule, for example `Europe/Kyiv`. |
| `/settings teams` | Choose a game and enter comma-separated catalog names or PandaScore team IDs. Use `default` to follow the catalog or an explicit deployment override, or `none` to disable that game. |
| `/settings add-team` | Add or update a name and its PandaScore team ID in this server's catalog. |
| `/settings team-catalog` | Browse the server's team catalog by game. |
| `/settings notifications` | Enable or disable schedules, reminders, map/game results, and series results individually. |
| `/settings reminder` | Set the reminder lead time from 1 to 1,440 minutes. The default is 30 minutes. |
| `/settings organizer-role` | Add, remove, or clear roles saved for future group commands. |
| `/settings ping-role` | Choose a role for one game's reminders. Omit the role to clear it. The role must be mentionable or the bot must have permission to mention it. |
| `/settings twitch` | Set comma-separated Twitch handles within the configured limit or HTTPS channel links for one game. Use `default` to reset or `none` to hide links. |
| `/settings show` | View the settings privately. |

`/settings set` continues to save the channel and time zone together. If a server has no saved announcement channel, the deployment channel remains the fallback for its own server. Reminder mentions are limited to the configured role for that game.

The alias maps in `appsettings.json` seed each catalog on its first settings save. Each server then keeps its own copy in SQLite. Adding a team makes it available for selection. Servers using the catalog as their followed list also begin following the added team. A server with an explicit followed list can select the new team with `/settings teams`.

Daily schedules show **Watch** when PandaScore lists a preferred Twitch channel for the match. Otherwise they show the preferred links as **Twitch channels**. Defaults are `cs2_maincast` and `cs2_maincast2` for CS2, and `ghostik` and `dota2_maincast` for Dota 2.

### Settings list limits

Set `Discord:MaxFollowedTeamsPerGame` and `Discord:MaxTwitchChannelsPerGame` in
`appsettings.json` (defaults 20 and 5). Environment overrides use
`Discord__MaxFollowedTeamsPerGame` and `Discord__MaxTwitchChannelsPerGame`.
Both values must be positive. Restart the bot after changing them. Dashboard list
controls and server validation, plus slash commands, use these settings. Existing
saved lists remain intact. The dashboard also enforces text-input lengths of
4,000 characters for teams and 1,000 for Twitch channels.

### Followed esports teams

| Discipline | Main rosters | PandaScore team IDs |
| --- | --- | --- |
| CS2 | NAVI, FUT Esports, Monte, B8, Inner Circle Esports, G2 | 3216, 136955, 131441, 129381, 136497, 3210 |
| Dota 2 | NAVI, Monte | 1699, 132557 |

Team IDs were verified against PandaScore on 2026-11-09. No FUT Dota 2 main
roster was returned. Academy/junior teams and similarly named teams are not
followed. A junior team may still appear as an opponent of a followed main team.
This configuration follows exact roster identities, not player nationalities.

The new default is **only followed main teams at all tiers**, replacing the old
general S/A-tier CS2 feed. This includes qualifiers and unknown tournament tiers.
Set `PandaScore:IncludedTournamentTiers` to `["s", "a"]` to additionally restrict
followed matches to those tiers; leave it empty for all tiers. Overrides in local
development settings or environment variables can retain an older tier restriction.

The bot follows the IDs in the configured team alias maps by default.
`PandaScore:CounterStrikeTeamIds` and `PandaScore:Dota2TeamIds` can optionally
override those defaults. An explicit empty list disables that discipline.
Verify replacement IDs with PandaScore before changing them.

Schedules are paginated by discipline and tournament. Notifications include
starting-within-30-minutes alerts, CS2 map/Dota game results, and series results.
The schedule date uses `PandaScore:TimeZoneId` (default `Europe/Kyiv`); Discord
timestamps display in each viewer's timezone. Running matches are fetched across
date boundaries, and completed matches are selected by completion date.

Requests are paginated rather than silently capped at 100 records. Provider
failures abort the synchronization instead of publishing an incomplete empty feed.
Announcement history is stored in SQLite, scoped to destination channel,
discipline, event kind and provider ID. Recorded publications survive restarts.
Reschedule-message edits and per-guild subscriptions remain future work.

### Live match alerts and Twitch links

The bot posts a start alert the first time PandaScore reports a followed series as running.
Use the `match-starts` option of `/settings notifications` to control these alerts.
Set `Twitch__ClientId` and `Twitch__ClientSecret` in the deployment environment
(`/opt/happymix/bot.env` on the VM) using credentials from a Twitch developer application.
Reminders (using the configured lead time), match-start alerts, and results after each map
link only preferred channels that Twitch reports live in the matching game category
when the bot sends the message. A live channel can be showing a different match.
These notifications still post without Twitch links if credentials are missing or the lookup fails.

### Saved gaming groups

Use `/group create name:Friday` to create an invite-only group. The creator can use
`/group invite` to save an invitation and send a DM with **Accept** and **Decline** buttons.
If the DM is blocked, members can find the invitation with `/group list` and respond with
`/group join` or `/group decline`. Members can leave with `/group leave`. Use `/help` for an overview of bot commands.

The organizer and members with Manage Server or Administrator can invite and remove
members, revoke invitations, or delete the group. The organizer can close the group
with `/group delete`. When organizer roles are configured, group creation requires
one of those roles or Manage Server or Administrator permission.

### One-off availability

Use `/availability add` or `/availability edit` with local dates and times for both endpoints,
for example `start:2026-12-01 22:00 end:2026-12-02 01:00 timezone:Europe/Kyiv`.
Choose the required `timezone` from autocomplete suggestions. Times skipped or repeated by
daylight saving are rejected. Discord displays saved times
in each viewer's local timezone. Use `/availability list` to get the ID for `edit` or `remove`.

For `/availability set today` and `/availability set timetable`, enter local times such as
`18:30` and `22:00`, or select `all_day`. The optional `timezone` offers named suggestions
and defaults to the server time zone. An earlier end time means the following day.
Use `tentative` for uncertain availability.

### Steam game news and Discord commands

Each news subscription chooses its kinds of news (`GameNews.Sources` flags, migration `20261129000100_AddGameNewsSources`): patch notes (`steam_community_announcements` posts tagged `patchnotes`), other announcements from the Steam page, and press articles (every other feed). New and existing subscriptions post patch notes and announcements; the creator or an administrator changes this on the game's card. Newly ticked kinds start from that moment: posts already out are recorded as delivered. The reader paginates back to the subscription creation time and retains per-post delivery deduplication. Newly created news and release channels are placed in the `Bot Notifications` category. Existing channels retain their locations.


Use the dashboard's **Game news** tab or `/game-news create` with a Steam App ID or
store link and a display name. HappyMix creates one channel and role per game per
server. Any member can join or leave the role. The creator and administrators can
delete the subscription and its Discord resources. The bot needs Manage Channels,
Manage Roles, and the ability to mention its non-mentionable subscription role
(the Mention Everyone permission in the news channel). Its role must be above the
roles it manages. Notifications whitelist only the subscription role.

Every ten minutes HappyMix checks Steam announcements, skips posts from before the
subscription, and records delivered IDs in SQLite. Release, playtest and update
headings are inferred from announcement titles. Every post links to the source.
Silent builds and unannounced store or playtest state changes are outside this feed.

`/dashboard` opens the dashboard. Use `/event list`, `/event groups` and `/event show`
to find IDs and dates, then `/event create`, `/event respond`, `/event confirm` or
`/event cancel` to manage events in Discord.

## For developers

### Project structure

- `src/HappyMix.Domain` contains enterprise rules and domain models. It has no project dependencies.
- `src/HappyMix.Application` contains use cases and abstractions. It depends only on Domain.
- `src/HappyMix.Infrastructure` implements Application abstractions for external concerns.
- `src/HappyMix.Api` is the dashboard's JSON API (`/api/v1`) and serves the site. It knows nothing of Discord.Net.
- `src/HappyMix.Web` is the dashboard: React and TypeScript, built into `src/HappyMix.Bot/spa`.
- `src/HappyMix.Bot` is the Discord.Net adapter and composition root.
- `tests/HappyMix.Application.Tests` contains application unit tests.

### SQLite persistence

Startup creates the data directory and applies versioned EF Core migrations before
connecting Discord or starting Quartz. An invalid path or failed migration stops
startup; the bot does not silently fall back to memory.

```json
"Storage": {
  "DatabasePath": "data/happymix.db",
  "ReplayExistingResultsOnFirstRun": false
}
```

The local path is relative to the process working directory. Override it with
`Storage__DatabasePath` for an absolute deployment path. Keep the same file and
announcement-channel ID across restarts. Each database operation uses a new EF
context; run only one publishing bot instance against this file.

On the **first successful synchronization for a new database/channel**, the default
policy records already completed series and maps/games as historical, without
posting their results. Today's schedule and upcoming reminders can still post.
This avoids replaying all available results when moving from the old in-memory
implementation. Set `ReplayExistingResultsOnFirstRun=true` before the first sync
to intentionally replay them. Changing the flag later does not reset history.
The old process's memory cannot be imported, so the daily schedule or a still-upcoming
reminder may be posted once on the first SQLite rollout.

Delivery is not exactly once: if Discord accepts a message and the process crashes
before the marker commits, that message may be sent again. Failed sends are not
marked as delivered. Multi-page schedules can replay earlier pages if a later page
fails. Unique database keys prevent duplicate marker rows, not duplicate sends
from multiple running bot instances.

For an offline backup, stop the bot cleanly before copying the data directory.
For online backups use SQLite's backup API, not a raw copy of an active database.
Restore while the bot is stopped and retain the channel configuration. Automated
backup/restore is still planned (see the roadmap).

See [Day 1 implementation and verification](docs/SQLITE_DAY1.md).

See [the implementation plan and verified identities](docs/ESPORTS_IMPLEMENTATION.md).
API references: [Dota 2 upcoming matches](https://developers.pandascore.co/reference/get_dota2_matches_upcoming),
[team matches](https://developers.pandascore.co/reference/get_teams_teamidorslug_matches).

### Dashboard localization

The texts live under `src/HappyMix.Bot/Resources/Web`, one file per area and language:
`App` holds the dashboard's own texts, the others (`Common`, `Messages`, `Events`…, listed in
`DashboardText.Areas`) what the bot posts and the messages of errors. A key is unique across
all the files, so a text is looked up by its key alone. English is the neutral fallback language, stored
in its satellite resource assembly. Keep keys stable when editing visible wording,
and preserve format placeholders such as `{0}` across languages.

After changing them run `npm run texts` in `src/HappyMix.Web`, which writes `src/texts/*.json`
for the pages; CI checks that they match. Pages use `t('Key')` without the `App_`, the bot
`NotificationText.Get(language, "Resource_Key")`.
`DashboardLocalization.Message` adapts English messages supplied by application
errors and Discord command metadata to the resource keys.
Unknown messages retain their original text. New texts should use direct
stable-key lookups and an entry in each language file.

### Progress dashboard

[docs/ROADMAP.md](docs/ROADMAP.md) is the source of truth for what is done and what is planned, day by day since
November 9, 2026. After editing it, regenerate the offline dashboard and commit both files:

```powershell
python tools/build_progress.py
python tools/build_progress.py --check
```

The generator uses only Python's standard library, and `docs/progress.html` opens directly from disk.

### Releases and CI

Work happens on `feature/…` or `fix/…` branches with a pull request to `main`. Each release adds
`src/HappyMix.Bot/Releases/vX.Y.Z.json` (patch notes in English, Ukrainian and Russian), a section in
[the release history](docs/CHANGELOG.md) and a roadmap row. A version tag on the merged `main` commit builds,
tests and deploys production; after the health check the bot posts the Ukrainian notes in `bot-releases`. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the full process.

Pull requests targeting main run validation. New PR commits cancel older in-progress checks. Main pushes do not repeat those checks; version tags run validation plus image publication and deployment. Completed checks for earlier PR commits remain in history because they validated different code.

Failed deployments collect bounded container status and up to 200 diagnostic lines selected from the last 5,000 log lines, with runtime environment values redacted. The **Production diagnostics (manual)** workflow can inspect an existing stopped or running container without rebuilding, redeploying, or modifying the database. Existing tags are immutable; retrying a tag does not incorporate newer workflow/source changes.

The v0.0.2 Linux startup failed during Discord command registration because two choice labels used a legacy source encoding. The corrective v0.0.3 release uses UTF-8 explicitly on every build platform and validates slash-command text. v0.0.2 remains an immutable tag on its original merge commit.
