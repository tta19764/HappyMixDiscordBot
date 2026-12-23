# Looks rented with coins

Status: built, 2026-12-22. It waits for review.

Members rent decorations for their picture, name and mini profile with the coins they earn. Everyone on the server sees them on the site. Discord itself doesn't change: bots can't add frames or badges there.

## What can be rented

| Kind | What it is | Where it shows | First set |
| --- | --- | --- | --- |
| Frame | A border around the picture, still or moving | Everywhere a picture shows | 8: 4 still, 4 moving (glow, spinning gradient, pixel fire, orbit) |
| Badge | A small icon beside the name, moves once when pointed at | Members, Leaderboard, mini profile, profile | 10 |
| Name style | A two-color name, or a slow shine | Members, Leaderboard, mini profile, profile | 5 |
| Name font | Typewriter, book, handwritten, small capitals, slanted, wide; from fonts the device already has | Everywhere a name shows | 6 |
| Nameplate | A moving background behind the name | Everywhere a name shows | 6 |
| Card effect | A quiet moving background | Mini profile and profile only | 5: snow, stars, embers, grid, waves |

One of each kind is worn at a time. All are drawn in code, in the style of our own icons, so they need no files and follow the color theme.

## Renting

- A new tab **Looks** on the Coins page: a live preview of your own card on top, the looks below as bordered tiles with a price. Pressing one tries it on for free; **Rent** pays.
- Paid by the week. It renews on its own unless you turn that off; with too few coins it ends and a notice tells you. Stopping keeps it until the paid time ends.
- Suggested prices a week: badge 40, name style 60, name font 60, still frame 60, card effect 100, nameplate 100, moving frame 120. An active member earns about 50 coins a day with the usual settings (2 hours in voice and 30 messages).
- What you rent stays on that server, like the coins.

## Earned looks

Ten more looks can't be rented, only earned, and then stay for good. They aren't free for administrators either, but can be given as presents.

| Look | Earned by | Usual goal |
| --- | --- | --- |
| Badge: microphone, speech bubble, gamepad, shield | The weekly title for voice, messages, games or Dota 2 winrate | 1 |
| Badge: quill | Messages written | 5,000 |
| Badge: dice | Bets won | 10 |
| Moving frame: champion | Weekly titles of any kind | 5 |
| Moving frame: sound waves | Hours in voice with the mic on | 100 |
| Name style: legend | Hours in games | 500 |
| Card effect: falling coins | Coins earned | 10,000 |

The Looks tab shows how far you are. Everything counts from when the bot began counting. The job that charges for looks also gives the earned ones, with a notice. Administrators change each goal or turn a look off in Settings > Coins.

## Free for everyone

In "My mini profile", for the mini profile and the profile alike:

- A picture or a GIF, with the part of it that shows. The file is kept as it is and the browser shows the chosen part, so a GIF keeps moving.
- Or the banner of one's Discord profile. The bot asks Discord for it at most every 30 minutes for each person.
- On top only, or behind everything; there the words get a tint under them.
- Two colors that blend, from the ready ones or any other.
- A picture that moves on Discord moves here too.

## For administrators

In Settings > Members: whether profiles may have GIFs, and the largest one (1 to 16 MB, usually 8). On someone's profile: take their picture or banner away.

In Settings > Coins, under a heading **Looks**:

- Looks can be rented: yes or no.
- **Free for administrators**: yes or no; on at first.
- The price of each kind, and of a single look when it should differ.
- Hide a look from the shop. Those already renting it keep it until the paid time ends.
- Give a look to a member for free, for a while or for good, as a prize.

## Kept calm

- With "reduce motion" on, everything stands still.
- Looks move wherever someone is shown, and stand still with reduced motion. Card effects are drawn only while on the screen.
- Everyone can turn off other people's effects for themselves, in the same place as the theme.
- A name style must stay readable: its colors are checked against every theme.

## How it is built

1. **Data and rules.** Tables `LookRentals` (member, look, paid until, renews, given by) and `LookPrices`. The same steps as rented roles: take the coins, extend, end when they run out; the job that does it for roles does it for looks. Coin history gets the kind `look`.
2. **Drawing.** One list of looks in the site's code with an id for each; the server knows only ids, kinds and prices. The shared picture and name components wear them, so every page gets them at once. What people wear comes with the list of names every page already loads.
3. **Shop and settings.** The Looks tab, the settings, giving a look away.
4. **Tests.** Paying, renewing, running out, free for administrators, a hidden look, two servers apart, reduced motion.

Someone can have several looks of a kind and switch between them. When "Free for administrators" is turned off, what an administrator took for free ends with its week instead of starting to cost coins.

## Still open

- Whether members may also buy a look for good, at about ten times the weekly price.
