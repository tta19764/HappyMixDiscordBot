# Routes that were migrated

Every route of the old site on 2026-12-22, by area of the new menu: 209 of 209 have a replacement in the new dashboard.
The old pages were removed in v0.3.1. Addresses of pages lead to the new ones (`SitePages.UseOldAddresses`, `src/lib/address.ts`); addresses of actions are gone, apart from those that stay on the server.

## Sign-in and shell

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/` | GET | `DashboardController.Index` | `/app` |
| [x] | `/info` | GET | `DashboardInfo.Info` | `/app/servers/{id}/help and GET /api/v1/servers/{id}/commands` |
| [x] | `/language` | POST | `DashboardController.SetLanguage` | `PUT /api/v1/session/language` |
| [x] | `/live/{guildId}` | GET | `DashboardLive.Live` | reused as it is |
| [x] | `/login` | GET | `DashboardController.Login` | `stays on the server, redrawn without the old layout` |
| [x] | `/login` | POST | `DashboardController.LoginWithDiscord` | `stays on the server: it goes on to Discord` |
| [x] | `/logout` | POST | `DashboardController.Logout` | reused as it is |
| [x] | `/nav-order` | POST | `DashboardController.SetNavOrder` | `/api/v1/servers/{id}/pins` |
| [x] | `/notices/{guildId}` | GET | `DashboardLive.Notices` | `/api/v1/servers/{id}/notices` |
| [x] | `/notices/{guildId}/read` | POST | `DashboardLive.ReadNotices` | `/api/v1/servers/{id}/notices` |
| [x] | `/signed-out` | GET | `DashboardController.SignedOut` | `stays on the server: /login?signedOut=true` |
| [x] | `/theme` | POST | `DashboardController.SetTheme` | cookie set in the browser |

## Home

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/home/{guildId}` | GET | `DashboardHome.Home` | `/app/servers/{id}` |

## Plan

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/availability/{guildId}` | GET | `DashboardController.Availability` | `/app/servers/{id}/availability` |
| [x] | `/availability/{guildId}` | POST | `DashboardController.Save` | `PUT /api/v1/servers/{id}/availability/week`, `…/days/{date}` |
| [x] | `/availability/{guildId}/dnd` | POST | `DashboardController.AddDoNotDisturb` | `/api/v1/servers/{id}/availability/quiet` |
| [x] | `/availability/{guildId}/dnd/remove` | POST | `DashboardController.RemoveDoNotDisturb` | `DELETE /api/v1/servers/{id}/availability/quiet/{id}` |
| [x] | `/availability/{guildId}/voice/apply` | POST | `DashboardVoice.ApplyVoiceSuggestion` | `/api/v1/servers/{id}/availability/voice/suggestion/accept` |
| [x] | `/availability/{guildId}/voice/dismiss` | POST | `DashboardVoice.DismissVoiceSuggestion` | `/api/v1/servers/{id}/availability/voice/suggestion/dismiss` |
| [x] | `/availability/{guildId}/voice/work` | POST | `DashboardVoice.AddVoiceWorkHours` | `/api/v1/servers/{id}/availability/voice/work` |
| [x] | `/availability/{guildId}/voice/work/remove` | POST | `DashboardVoice.RemoveVoiceWorkHours` | `DELETE /api/v1/servers/{id}/availability/voice/work/{id}` |
| [x] | `/availability/{guildId}/voice/{memberId}` | GET | `DashboardVoice.VoiceHabits` | `/api/v1/servers/{id}/availability/voice` |
| [x] | `/events/{guildId}` | GET | `DashboardEvents.Events` | `/app/servers/{id}/events` |
| [x] | `/events/{guildId}/availability` | GET | `DashboardEvents.EventAvailability` | `/api/v1/servers/{id}/availability/board` |
| [x] | `/events/{guildId}/new` | GET | `DashboardEvents.NewEvent` | `/app/servers/{id}/events/new` |
| [x] | `/events/{guildId}/new` | POST | `DashboardEvents.CreateEvent` | `/api/v1/servers/{id}/events` |
| [x] | `/events/{guildId}/{eventId:guid}` | GET | `DashboardEvents.EventDetail` | `/app/servers/{id}/events/{eventId}` |
| [x] | `/events/{guildId}/{eventId:guid}/cancel` | POST | `DashboardEvents.CancelEvent` | `/api/v1/servers/{id}/events/{eventId}/cancel` |
| [x] | `/events/{guildId}/{eventId:guid}/confirm` | POST | `DashboardEvents.ConfirmEvent` | `/api/v1/servers/{id}/events/{eventId}/dates/{date}/confirm` |
| [x] | `/events/{guildId}/{eventId:guid}/confirm-all` | POST | `DashboardEvents.ConfirmEventSeries` | `/api/v1/servers/{id}/events/{eventId}/confirm` |
| [x] | `/events/{guildId}/{eventId:guid}/respond` | POST | `DashboardEvents.RespondToEvent` | `PUT /api/v1/servers/{id}/events/{eventId}/dates/{date}/answer` |
| [x] | `/events/{guildId}/{eventId:guid}/transfer` | POST | `DashboardEvents.TransferEvent` | `PUT /api/v1/servers/{id}/events/{eventId}/organizer` |
| [x] | `/votes/{guildId}` | GET | `DashboardPolls.Votes` | `/app/servers/{id}/votes` |
| [x] | `/votes/{guildId}/buy` | POST | `DashboardPolls.CreateBuyVote` | `/api/v1/servers/{id}/votes` |
| [x] | `/votes/{guildId}/new` | POST | `DashboardPolls.CreatePoll` | `/api/v1/servers/{id}/votes` |
| [x] | `/votes/{guildId}/{pollId:guid}/boost` | POST | `DashboardPolls.BoostPoll` | `PUT /api/v1/servers/{id}/votes/{pollId}/extra` |
| [x] | `/votes/{guildId}/{pollId:guid}/close` | POST | `DashboardPolls.ClosePoll` | `/api/v1/servers/{id}/votes/{pollId}/end` |
| [x] | `/votes/{guildId}/{pollId:guid}/vote` | POST | `DashboardPolls.VotePoll` | `PUT /api/v1/servers/{id}/votes/{pollId}/answer` |

## Groups

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/groups/{guildId}` | GET | `DashboardGroups.Groups` | `/app/servers/{id}/groups` |
| [x] | `/groups/{guildId}/new` | GET | `DashboardGroups.NewGroup` | `/app/servers/{id}/groups?new=true` |
| [x] | `/groups/{guildId}/new` | POST | `DashboardGroups.CreateGroup` | `POST /api/v1/servers/{id}/groups` |
| [x] | `/groups/{guildId}/repair-roles` | POST | `DashboardGroups.RepairAllGroupRoles` | `POST /api/v1/servers/{id}/groups/repair-roles` |
| [x] | `/groups/{guildId}/{groupId:guid}` | GET | `DashboardGroups.Group` | `/app/servers/{id}/groups/{groupId}` |
| [x] | `/groups/{guildId}/{groupId:guid}/close` | POST | `DashboardGroups.CloseGroup` | `DELETE /api/v1/servers/{id}/groups/{groupId}` |
| [x] | `/groups/{guildId}/{groupId:guid}/description` | POST | `DashboardGroups.EditGroupDescription` | `PUT /api/v1/servers/{id}/groups/{groupId}/about` |
| [x] | `/groups/{guildId}/{groupId:guid}/games` | POST | `DashboardGroups.AddGroupGame` | `POST /api/v1/servers/{id}/groups/{groupId}/games` |
| [x] | `/groups/{guildId}/{groupId:guid}/games/{gameId:guid}` | POST | `DashboardGroups.UpdateGroupGame` | `PUT /api/v1/servers/{id}/groups/{groupId}/games/{gameId}` |
| [x] | `/groups/{guildId}/{groupId:guid}/games/{gameId:guid}/remove` | POST | `DashboardGroups.RemoveGroupGame` | `DELETE /api/v1/servers/{id}/groups/{groupId}/games/{gameId}` |
| [x] | `/groups/{guildId}/{groupId:guid}/image` | GET | `DashboardGroupImages.GroupImageFile` | `GET /api/v1/servers/{id}/groups/{groupId}/image` or `/background` |
| [x] | `/groups/{guildId}/{groupId:guid}/image` | POST | `DashboardGroupImages.SaveGroupImage` | `PUT` or `DELETE /api/v1/servers/{id}/groups/{groupId}/image` or `/background` |
| [x] | `/groups/{guildId}/{groupId:guid}/invitation` | POST | `DashboardGroups.RespondToInvitation` | `PUT /api/v1/servers/{id}/groups/{groupId}/invitation` |
| [x] | `/groups/{guildId}/{groupId:guid}/invite` | POST | `DashboardGroups.InviteToGroup` | `POST /api/v1/servers/{id}/groups/{groupId}/invites` |
| [x] | `/groups/{guildId}/{groupId:guid}/join` | POST | `DashboardGroupJoin.RequestToJoinGroup` | `PUT /api/v1/servers/{id}/groups/{groupId}/request` |
| [x] | `/groups/{guildId}/{groupId:guid}/join/cancel` | POST | `DashboardGroupJoin.CancelJoinRequest` | `DELETE /api/v1/servers/{id}/groups/{groupId}/request` |
| [x] | `/groups/{guildId}/{groupId:guid}/leave` | POST | `DashboardGroups.LeaveGroup` | `POST /api/v1/servers/{id}/groups/{groupId}/leave` |
| [x] | `/groups/{guildId}/{groupId:guid}/live` | POST | `DashboardGroups.SetLiveSharing` | `PUT /api/v1/servers/{id}/groups/{groupId}/sharing` |
| [x] | `/groups/{guildId}/{groupId:guid}/live/channel` | POST | `DashboardGroups.SetLiveChannel` | `PUT /api/v1/servers/{id}/groups/{groupId}/notifications/posts` |
| [x] | `/groups/{guildId}/{groupId:guid}/members/{memberId}/remove` | POST | `DashboardGroups.RemoveGroupMember` | `DELETE /api/v1/servers/{id}/groups/{groupId}/members/{memberId}` |
| [x] | `/groups/{guildId}/{groupId:guid}/members/{memberId}/repair` | POST | `DashboardGroups.RepairMemberRoles` | `POST /api/v1/servers/{id}/groups/{groupId}/members/{memberId}/repair` |
| [x] | `/groups/{guildId}/{groupId:guid}/open` | POST | `DashboardGroupJoin.SetGroupOpen` | `PUT /api/v1/servers/{id}/groups/{groupId}/about` |
| [x] | `/groups/{guildId}/{groupId:guid}/requests/{memberId}` | POST | `DashboardGroupJoin.ResolveJoinRequest` | `PUT /api/v1/servers/{id}/groups/{groupId}/requests/{memberId}` |
| [x] | `/groups/{guildId}/{groupId:guid}/stats/aram` | POST | `DashboardGroups.FindGroupAram` | `POST /api/v1/servers/{id}/groups/{groupId}/stats/matches/{matchId}/aram` |
| [x] | `/groups/{guildId}/{groupId:guid}/stats/recaps` | POST | `DashboardGroups.SetRecapChannel` | `PUT /api/v1/servers/{id}/groups/{groupId}/notifications/posts` |
| [x] | `/groups/{guildId}/{groupId:guid}/stats/refresh` | POST | `DashboardGroups.RefreshGroupStats` | `POST /api/v1/servers/{id}/groups/{groupId}/stats/refresh` |
| [x] | `/groups/{guildId}/{groupId:guid}/stats/share` | POST | `DashboardGroups.SetStatsSharing` | `PUT /api/v1/servers/{id}/groups/{groupId}/sharing` |
| [x] | `/groups/{guildId}/{groupId:guid}/suggest` | POST | `DashboardGroupJoin.SuggestGroupGame` | `POST /api/v1/servers/{id}/groups/{groupId}/games` |
| [x] | `/groups/{guildId}/{groupId:guid}/suggestions/{suggestionId:guid}` | POST | `DashboardGroupJoin.ResolveGameSuggestion` | `PUT /api/v1/servers/{id}/groups/{groupId}/suggestions/{suggestionId}` |
| [x] | `/groups/{guildId}/{groupId:guid}/tags` | POST | `DashboardPolls.SetGroupTags` | `PUT /api/v1/servers/{id}/groups/{groupId}/about` |
| [x] | `/groups/{guildId}/{groupId:guid}/watch` | POST | `DashboardWatchlist.AddWatchItem` | `POST /api/v1/servers/{id}/groups/{groupId}/watchlist` |
| [x] | `/groups/{guildId}/{groupId:guid}/watch/{itemId:guid}` | POST | `DashboardWatchlist.UpdateWatchItem` | `PUT /api/v1/servers/{id}/groups/{groupId}/watchlist/{titleId}` |

## Games

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/clips/{guildId}` | GET | `DashboardClips.Clips` | `GET clips` |
| [x] | `/clips/{guildId}/favorites` | GET | `DashboardClips.ClipFavorites` | `GET clips?view=favorites` |
| [x] | `/clips/{guildId}/mine` | GET | `DashboardClips.MyClips` | `GET clips?view=mine` |
| [x] | `/clips/{guildId}/mine/favorites` | GET | `DashboardClips.MyClipFavorites` | `GET clips?view=myFavorites` |
| [x] | `/clips/{guildId}/scan` | POST | `DashboardClips.ScanClips` | `POST clips/scan` |
| [x] | `/clips/{guildId}/{clipId}/delete` | POST | `DashboardClips.DeleteClip` | `DELETE clips/{clipId}` |
| [x] | `/clips/{guildId}/{clipId}/favorite` | POST | `DashboardClips.SetClipFavorite` | `PUT clips/{clipId}/favorite` |
| [x] | `/clips/{guildId}/{clipId}/repost` | POST | `DashboardClips.RepostClip` | `POST clips/{clipId}/posts` |
| [x] | `/esports/{guildId}` | GET | `DashboardEsports.EsportsHome` | `/app/servers/{id}/esports` |
| [x] | `/esports/{guildId}/bet` | POST | `DashboardCoins.Bet` | `POST /api/v1/servers/{guildId}/esports/{game}/bets` |
| [x] | `/esports/{guildId}/{game}` | GET | `DashboardEsports.EsportsGame` | `/app/servers/{id}/esports/{game}` |
| [x] | `/game-features/{guildId}` | GET | `DashboardGameFeatures.GameFeatures` | `/app/servers/{id}/games` |
| [x] | `/game-features/{guildId}/cs2/positions` | GET | `DashboardUtilityPositions.UtilityPositions` | `GET /api/v1/servers/{guildId}/games/cs2/lineups` |
| [x] | `/game-features/{guildId}/cs2/positions/delete` | POST | `DashboardUtilityPositions.DeleteUtilityPosition` | `DELETE /api/v1/servers/{guildId}/games/cs2/lineups/maps/{map}/positions` |
| [x] | `/game-features/{guildId}/cs2/positions/image` | POST | `DashboardUtilityPositions.SaveUtilityMapImage` | `PUT /api/v1/servers/{guildId}/games/cs2/lineups/maps/{map}/image` |
| [x] | `/game-features/{guildId}/cs2/positions/save` | POST | `DashboardUtilityPositions.SaveUtilityPosition` | `PUT /api/v1/servers/{guildId}/games/cs2/lineups/maps/{map}/positions` |
| [x] | `/game-features/{guildId}/cs2/utility` | GET | `DashboardUtility.Utility` | `GET /api/v1/servers/{guildId}/games/cs2/lineups` |
| [x] | `/game-features/{guildId}/cs2/utility/add` | POST | `DashboardUtility.AddUtility` | `POST /api/v1/servers/{guildId}/games/cs2/lineups` |
| [x] | `/game-features/{guildId}/cs2/utility/channels` | POST | `DashboardUtility.SaveUtilityChannels` | `PUT /api/v1/servers/{guildId}/games/cs2/lineups/channels` |
| [x] | `/game-features/{guildId}/cs2/utility/channels/create` | POST | `DashboardUtility.CreateUtilityChannel` | `POST /api/v1/servers/{guildId}/games/cs2/lineups/maps/{map}/channel` |
| [x] | `/game-features/{guildId}/cs2/utility/maps/{map}/image` | GET | `DashboardUtilityPositions.UtilityMapImage` | `GET /api/v1/servers/{guildId}/games/cs2/lineups/maps/{map}/image` |
| [x] | `/game-features/{guildId}/cs2/utility/scan` | POST | `DashboardUtility.ScanUtility` | `POST /api/v1/servers/{guildId}/games/cs2/lineups/scan` |
| [x] | `/game-features/{guildId}/cs2/utility/{id:guid}/delete` | POST | `DashboardUtility.DeleteUtility` | `DELETE /api/v1/servers/{guildId}/games/cs2/lineups/{id}` |
| [x] | `/game-features/{guildId}/cs2/utility/{id:guid}/save` | POST | `DashboardUtility.SaveUtility` | `PUT /api/v1/servers/{guildId}/games/cs2/lineups/{id}` |
| [x] | `/game-features/{guildId}/dota-meta` | POST | `DashboardGameFeatures.SaveDotaMeta` | `PUT /api/v1/servers/{id}/games/dota2/meta/posts` |
| [x] | `/game-features/{guildId}/dota-meta/channel` | POST | `DashboardGameFeatures.CreateDotaMetaChannel` | `POST /api/v1/servers/{id}/games/dota2/meta/posts/channel` |
| [x] | `/game-features/{guildId}/dota-meta/post` | POST | `DashboardGameFeatures.PostDotaMetaNow` | `POST /api/v1/servers/{id}/games/dota2/meta/posts/now` |
| [x] | `/game-features/{guildId}/league-of-legends/aram` | POST | `DashboardGameFeatures.FindAramFromFeatures` | `POST /api/v1/servers/{id}/games/lol/matches/{matchId}/aram` |
| [x] | `/game-features/{guildId}/{game}` | GET | `DashboardGameFeatures.GameFeaturePage` | `/app/servers/{id}/games/{game}/{tab}` |
| [x] | `/game-features/{guildId}/{game}/stats/refresh` | POST | `DashboardGameFeatures.RefreshStatsFromFeatures` | `My stats (my-games/stats)` |
| [x] | `/game-features/{guildId}/{game}/stats/share` | POST | `DashboardGameFeatures.ShareStatsFromFeatures` | `My stats (my-games/stats)` |
| [x] | `/game-news/{guildId}` | GET | `DashboardGameNews.GameNews` | `/app/servers/{id}/news` |
| [x] | `/game-news/{guildId}` | POST | `DashboardGameNews.ChangeGameNews` | `/api/v1/servers/{guildId}/news` |
| [x] | `/media/{guildId}/search` | GET | `DashboardWatchlist.SearchMedia` | `GET /api/v1/servers/{id}/media` |

## Server

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/coins/{guildId}` | GET | `DashboardCoins.Coins` | `GET coins` |
| [x] | `/coins/{guildId}/appeal` | POST | `DashboardCoins.Appeal` | `POST coins/appeals` |
| [x] | `/coins/{guildId}/penalty` | POST | `DashboardCoins.Penalize` | `POST coins/penalties` |
| [x] | `/coins/{guildId}/rent` | POST | `DashboardCoins.RentRole` | `POST coins/rentals` |
| [x] | `/coins/{guildId}/rentals/{rentalId}/stop` | POST | `DashboardCoins.StopRental` | `DELETE coins/rentals/{rentalId}` |
| [x] | `/leaderboard/{guildId}` | GET | `DashboardLeaderboard.LeaderboardView` | `/app/servers/{id}/leaderboard` |
| [x] | `/members/{guildId}` | GET | `DashboardMembers.Members` | `/app/servers/{id}/people` |
| [x] | `/members/{guildId}/{userId}` | GET | `DashboardLeaderboard.MemberView` | `/app/servers/{id}/people/{memberId}` |
| [x] | `/members/{guildId}/{userId}/card` | GET | `DashboardLeaderboard.MemberCard` | `GET /api/v1/servers/{guildId}/members/{memberId}/card` |
| [x] | `/members/{guildId}/{userId}/regular` | POST | `DashboardMembership.SetRegular` | `PUT /api/v1/servers/{id}/membership/regulars/{memberId}` |
| [x] | `/soundpad/{guildId}` | GET | `DashboardSoundpad.Soundpad` | `GET soundpad` |
| [x] | `/soundpad/{guildId}/call` | POST | `DashboardSoundpad.CallSoundpadBot` | `POST soundpad/call` |
| [x] | `/soundpad/{guildId}/leave` | POST | `DashboardSoundpad.SendSoundpadBotAway` | `POST soundpad/leave` |
| [x] | `/soundpad/{guildId}/play/{soundId:guid}` | POST | `DashboardSoundpad.PlaySound` | `POST soundpad/sounds/{soundId}/play` |
| [x] | `/soundpad/{guildId}/sounds/{soundId:guid}.ogg` | GET | `DashboardSoundpad.SoundAudio` | `GET /api/v1/servers/{id}/soundpad/sounds/{soundId}/audio` |
| [x] | `/soundpad/{guildId}/sounds/{soundId:guid}/picture` | GET | `DashboardSoundpad.SoundPicture` | `GET /api/v1/servers/{id}/soundpad/sounds/{soundId}/picture` |

## Me

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/account/sync` | POST | `DashboardController.SyncWithDiscord` | `stays: the accounts tab sends its form there` |
| [x] | `/games/{guildId}` | GET | `DashboardMyGames.MyGames` | `/app/servers/{id}/my-games`, `/play`, `/accounts`, `/stats` |
| [x] | `/games/{guildId}/add` | POST | `DashboardMyGames.AddPlayerGame` | `POST me/games` |
| [x] | `/games/{guildId}/import` | POST | `DashboardMyGames.ImportSteamGames` | `POST me/games/import` |
| [x] | `/games/{guildId}/mark` | POST | `DashboardMyGames.MarkPlayerGame` | `PUT me/games/mark` |
| [x] | `/games/{guildId}/marks` | POST | `DashboardMyGames.SavePlayerGameMarks` | `PUT me/games/mark`: every mark saves at once` |
| [x] | `/games/{guildId}/playing` | POST | `DashboardMyGames.SetPlaying` | `PUT me/play` |
| [x] | `/games/{guildId}/playing/hide` | POST | `DashboardMyGames.HidePlayed` | `PUT me/play/games` |
| [x] | `/games/{guildId}/remove` | POST | `DashboardMyGames.RemovePlayerGame` | `POST me/games/remove`, undone by `me/games/restore` |
| [x] | `/games/{guildId}/riot` | POST | `DashboardMyGames.LinkRiot` | `POST me/game-accounts/riot` |
| [x] | `/games/{guildId}/riot/main` | POST | `DashboardMyGames.SetMainRiot` | `PUT me/game-accounts/riot/{id}/main` |
| [x] | `/games/{guildId}/riot/remove` | POST | `DashboardMyGames.RemoveRiot` | `DELETE me/game-accounts/riot/{id}` |
| [x] | `/games/{guildId}/riot/stats` | POST | `DashboardMyGames.SetRiotStats` | `PUT me/stats/accounts/{id}` |
| [x] | `/games/{guildId}/stats` | POST | `DashboardMyGames.ShareGameStats` | `PUT me/stats`, `PUT me/stats/accounts/{id}` |
| [x] | `/games/{guildId}/steam` | POST | `DashboardMyGames.LinkSteam` | `POST me/game-accounts/steam` |
| [x] | `/games/{guildId}/steam/discord` | POST | `DashboardMyGames.LinkDiscordSteam` | `POST me/game-accounts/steam/from-discord` |
| [x] | `/games/{guildId}/steam/label` | POST | `DashboardMyGames.SetSteamLabel` | `PUT me/game-accounts/steam/{id}/label` |
| [x] | `/games/{guildId}/steam/main` | POST | `DashboardMyGames.SetMainSteam` | `PUT me/game-accounts/steam/{id}/main` |
| [x] | `/games/{guildId}/steam/remove` | POST | `DashboardMyGames.RemoveSteamAccount` | `DELETE me/game-accounts/steam/{id}` |
| [x] | `/games/{guildId}/steam/return` | GET | `DashboardMyGames.SteamSignInReturn` | `stays: returns to the page it started from` |
| [x] | `/games/{guildId}/steam/signin` | GET | `DashboardMyGames.SteamSignIn` | `stays: `?app=true` from the new site` |
| [x] | `/games/{guildId}/steam/unlink` | POST | `DashboardMyGames.UnlinkSteam` | `DELETE me/game-accounts/steam/{id}` of the last one` |
| [x] | `/inventory/{guildId}` | GET | `DashboardInventory.Inventory` | `/app/servers/{id}/inventory` |
| [x] | `/inventory/{guildId}/accounts` | GET | `DashboardInventory.InventoryAccounts` | `/app/servers/{id}/inventory/accounts` |
| [x] | `/inventory/{guildId}/alerts/{game?}` | GET | `DashboardInventory.InventoryAlerts` | `/app/servers/{id}/inventory/alerts` |
| [x] | `/inventory/{guildId}/board` | GET | `DashboardInventory.InventoryBoard` | `/app/servers/{id}/inventory/board` |
| [x] | `/inventory/{guildId}/currency` | POST | `DashboardInventory.InventoryCurrency` | `PUT inventory/currency` |
| [x] | `/inventory/{guildId}/items/{game?}` | GET | `DashboardInventory.InventoryItems` | `/app/servers/{id}/inventory/items`, `cs2`, `dota2` |
| [x] | `/inventory/{guildId}/queue` | GET | `DashboardInventory.InventoryQueue` | `/app/servers/{id}/inventory/accounts` |
| [x] | `/inventory/{guildId}/share` | POST | `DashboardInventory.ShareInventory` | `PUT inventory/sharing` |
| [x] | `/inventory/{guildId}/watch` | POST | `DashboardInventory.WatchPrice` | `PUT inventory/alerts` |
| [x] | `/inventory/{guildId}/watch/remove` | POST | `DashboardInventory.RemovePriceWatch` | `DELETE inventory/alerts/{alertId}` |
| [x] | `/inventory/{guildId}/{memberId:long}` | GET | `DashboardInventory.MemberInventory` | `/app/servers/{id}/people/{memberId}/inventory` |
| [x] | `/inventory/{guildId}/{memberId:long}/accounts` | GET | `DashboardInventory.MemberInventoryAccounts` | `/app/servers/{id}/people/{memberId}/inventory` |
| [x] | `/inventory/{guildId}/{memberId:long}/items/{game?}` | GET | `DashboardInventory.MemberInventoryItems` | `/app/servers/{id}/people/{memberId}/inventory/items`, `cs2`, `dota2` |
| [x] | `/links/{guildId}` | GET | `DashboardLinks.LinksMoved` | `/app/servers/{id}/me/accounts` |
| [x] | `/links/{guildId}/approve/{requestId:guid}` | GET | `DashboardLinks.ApproveLink` | `/app/servers/{id}/me/accounts/approve/{requestId}` |
| [x] | `/links/{guildId}/approve/{requestId:guid}` | POST | `DashboardLinks.ConfirmLink` | `POST /api/v1/servers/{id}/me/accounts/requests/{requestId}/approve` |
| [x] | `/links/{guildId}/requests` | POST | `DashboardLinks.CreateLinkRequest` | `POST /api/v1/servers/{id}/me/accounts/requests` |
| [x] | `/links/{guildId}/requests/{requestId:guid}/revoke` | POST | `DashboardLinks.RevokeLinkRequest` | `DELETE /api/v1/servers/{id}/me/accounts/requests/{requestId}` |
| [x] | `/links/{guildId}/unlink/{alternateId}` | GET | `DashboardLinks.UnlinkPreview` | `GET /api/v1/servers/{id}/me/accounts/{accountId}/unlink` |
| [x] | `/links/{guildId}/unlink/{alternateId}` | POST | `DashboardLinks.Unlink` | `DELETE /api/v1/servers/{id}/me/accounts/{accountId}` |
| [x] | `/notifications/{guildId}/{scope}/{target:guid}` | GET | `DashboardNotificationSettings.NotificationSettings` | `/app/servers/{id}/events/{eventId} and groups/{groupId}/notifications` |
| [x] | `/notifications/{guildId}/{scope}/{target:guid}` | POST | `DashboardNotificationSettings.SaveNotificationSettings` | `PUT /api/v1/servers/{id}/events/{eventId}/notifications` |
| [x] | `/profile/{guildId}` | GET | `DashboardMembers.Profile` | `/app/servers/{id}/me` |
| [x] | `/profile/{guildId}/birthday` | POST | `DashboardMembers.SaveBirthday` | `PUT /api/v1/servers/{id}/me/birthday` |
| [x] | `/profile/{guildId}/birthday-alerts` | POST | `DashboardMembers.SaveBirthdayAlerts` | `PUT /api/v1/servers/{id}/me/birthday-alerts` |
| [x] | `/profile/{guildId}/episode-notices` | POST | `DashboardWatchlist.SaveEpisodeDelivery` | `PUT /api/v1/servers/{id}/me/episode-notices` |
| [x] | `/profile/{guildId}/links` | GET | `DashboardLinks.Links` | `/app/servers/{id}/me/accounts` |
| [x] | `/profile/{guildId}/stats` | POST | `DashboardMembers.ShareProfileStats` | `PUT /api/v1/servers/{id}/me/stats` |
| [x] | `/profile/{guildId}/watch` | GET | `DashboardWatchlist.ProfileWatch` | `/app/servers/{id}/me/watchlist` |
| [x] | `/profile/{guildId}/watch` | POST | `DashboardWatchlist.AddMyWatchItem` | `POST /api/v1/servers/{id}/groups/{myListId}/watchlist` |
| [x] | `/profile/{guildId}/watch/{itemId:guid}` | POST | `DashboardWatchlist.UpdateMyWatchItem` | `PUT /api/v1/servers/{id}/groups/{myListId}/watchlist/{itemId}` |
| [x] | `/steam-art/{appId}` | GET | `DashboardMyGames.SteamArtImage` | `GET /api/v1/servers/{id}/game-pictures/{appId}` |

## Admin

| Done | Route | Method | Now in | New |
| --- | --- | --- | --- | --- |
| [x] | `/activity/{guildId}` | GET | `DashboardActivity.Activity` | `/app/servers/{id}/activity` |
| [x] | `/activity/{guildId}/delete-channels` | POST | `DashboardActivity.DeleteInactiveChannels` | `POST /api/v1/servers/{id}/activity/idle/channels/delete` |
| [x] | `/activity/{guildId}/kick` | POST | `DashboardActivity.KickInactive` | `POST /api/v1/servers/{id}/activity/idle/members/remove` |
| [x] | `/dev/{guildId}` | GET | `DashboardDev.Dev` | `/app/servers/{id}/developer` |
| [x] | `/dev/{guildId}/jobs/{name}/run` | POST | `DashboardDev.DevRunJob` | `POST /api/v1/servers/{id}/bot/jobs/{name}/run` |
| [x] | `/dev/{guildId}/members/{userId}` | POST | `DashboardDev.DevMemberSettings` | `PUT /api/v1/servers/{id}/settings/members/{memberId}/inventory` |
| [x] | `/links/{guildId}/admin` | GET | `DashboardLinks.AdminLinks` | `/app/servers/{id}/account-links` |
| [x] | `/links/{guildId}/admin` | POST | `DashboardLinks.SaveAdminLink` | `POST /api/v1/servers/{id}/account-links` |
| [x] | `/logs/{guildId}` | GET | `DashboardLogs.Logs` | `/app/servers/{id}/logs` |
| [x] | `/logs/{guildId}/export` | GET | `DashboardLogs.ExportLogs` | `GET /api/v1/servers/{id}/logs/file` |
| [x] | `/logs/{guildId}/rows` | GET | `DashboardLogs.LogRows` | `GET /api/v1/servers/{id}/logs` |
| [x] | `/member-settings/{guildId}` | GET | `DashboardMemberSettings.OldMemberSettings` | `/app/servers/{id}/settings/members` |
| [x] | `/member-settings/{guildId}/{userId}/play` | POST | `DashboardMemberSettings.SetMemberPlay` | `PUT settings/members/{memberId}/play` |
| [x] | `/member-settings/{guildId}/{userId}/stats` | POST | `DashboardMemberSettings.SetMemberStats` | `PUT settings/members/{memberId}/stats` |
| [x] | `/newcomers/{guildId}` | GET | `DashboardNewcomers.Newcomers` | `/app/servers/{id}/membership` |
| [x] | `/newcomers/{guildId}/invite` | POST | `DashboardNewcomers.TemporaryInvite` | `POST /api/v1/servers/{id}/membership/invites` |
| [x] | `/newcomers/{guildId}/{userId}/{decision}` | POST | `DashboardNewcomers.DecideNewcomer` | `POST /api/v1/servers/{id}/membership/newcomers/{memberId}` |
| [x] | `/settings/{guildId}` | GET | `DashboardSettings.Settings` | `GET settings` |
| [x] | `/settings/{guildId}` | POST | `DashboardSettings.SaveSettings` | `PATCH settings` |
| [x] | `/settings/{guildId}/coins` | GET | `DashboardCoins.CoinSettings` | `GET settings` |
| [x] | `/settings/{guildId}/coins` | POST | `DashboardCoins.SaveCoinSettings` | `PATCH settings` |
| [x] | `/settings/{guildId}/coins/shop` | POST | `DashboardCoins.SaveShopRole` | `PUT settings/shop/{roleId}` |
| [x] | `/settings/{guildId}/esports-week` | POST | `DashboardSettings.PostEsportsWeekNow` | `POST settings/esports/week` |
| [x] | `/settings/{guildId}/members` | GET | `DashboardMemberSettings.MemberSettings` | `GET settings/members` |
| [x] | `/settings/{guildId}/members/{userId}` | GET | `DashboardMemberDebug.MemberDebug` | `/app/servers/{id}/settings/members/{memberId}` |
| [x] | `/settings/{guildId}/membership` | POST | `DashboardMembership.SaveMembershipSettings` | `PATCH settings` |
| [x] | `/settings/{guildId}/soundpad` | GET | `DashboardSoundpad.SoundpadSettings` | `GET settings/soundpad/sounds` |
| [x] | `/settings/{guildId}/soundpad` | POST | `DashboardSoundpad.SaveSoundpadSettings` | `PATCH settings` |
| [x] | `/settings/{guildId}/soundpad/bans` | POST | `DashboardSoundpad.BanFromSoundpad` | `PUT settings/soundpad/bans/{userId}` |
| [x] | `/settings/{guildId}/soundpad/bans/{userId}/remove` | POST | `DashboardSoundpad.UnbanFromSoundpad` | `DELETE settings/soundpad/bans/{userId}` |
| [x] | `/settings/{guildId}/soundpad/sounds` | POST | `DashboardSoundpad.AddSound` | `POST settings/soundpad/sounds` |
| [x] | `/settings/{guildId}/soundpad/sounds/{soundId:guid}` | POST | `DashboardSoundpad.UpdateSound` | `PUT settings/soundpad/sounds/{soundId}` |
| [x] | `/settings/{guildId}/soundpad/sounds/{soundId:guid}/delete` | POST | `DashboardSoundpad.DeleteSound` | `DELETE settings/soundpad/sounds/{soundId}` |
| [x] | `/settings/{guildId}/soundpad/test` | POST | `DashboardSoundpad.TestSoundpadVoice` | `POST settings/soundpad/test` |
| [x] | `/settings/{guildId}/teams` | GET | `DashboardSettings.SearchTeams` | `GET settings/{game}/teams` |
