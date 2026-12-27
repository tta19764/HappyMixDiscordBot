# HappyMix for Android

The dashboard as an app, with the same pages: planning, groups, members, coins, esports, the soundpad, clips, news,
games, inventories, the calendar, parcels, and for administrators activity, newcomers, roles, linked accounts, logs,
settings and sounds. Expo and React Native. Only the site has: videos as backgrounds, and approving a link between two
Discord accounts, which belongs in the other account's browser. Clips play in the browser inside the app; TikToks with
lineups in a player of its own (`react-native-webview`), which can go to a moment. Sliders stand still, `looks.tsx`
draws what `src/looks` does on the site, from the same lists and pictures, and `palettes.ts` has the colours of
`themes.css`.

- `app/` has the screens (Expo Router), `src/` everything they share.
- `@/…` is the site's source (`../HappyMix.Web/src`): the generated API client, the texts, the icons and a few rules
  without page code. Texts of the app itself are `App_Mobile_*` in the bot's `App.*.resx`.

Keep the versions of native libraries that `npx expo install --check` asks for: newer ones can break the Android build,
and CI's `mobile` job doesn't build it.

## Commands

`npm ci`, then:

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run bundle`: what CI runs.
- `npm run android`: builds and starts it on a phone or emulator. Needs the Android SDK and JDK 17.
- `npm run web`: the screens in a browser, for a quick look only.

`EXPO_PUBLIC_SITE=https://…` builds the app for one site; without it the sign-in screen asks for the address.

## APK

The workflow "Android app" builds one as the artifact `happymix-android`, with the repository variable `HAPPYMIX_SITE`
as the site. It is signed with the app's own key, or with Expo's public test key while there is none; the run's summary
says which. Never give an APK with the test key to members: anyone can sign with it.

`tools/new-app-key.ps1` makes the key once, saves it as the secrets `ANDROID_KEYSTORE` and `ANDROID_KEYSTORE_PASSWORD`, and
leaves a copy in the folder `HappyMix app key` of your user. Back that folder up: Android installs updates only when they
are signed with the same key. A phone that has the app with the test key must uninstall it first.

## Notifications

The bot sends what goes into the bell to phones too (`PhonePushes`), and reminders of events to those who asked for them.
By default a phone gets only what the
dashboard alone tells: not what the bot wrote to the person in Discord, not starts of matches, which are posted in a
channel, and not parcels, which Nova Poshta's own app tells about. More > Choose what to show changes that for all phones
of the person (`PushChoices`). Each kind is an Android category too (`src/pushKinds.ts`). Nothing is sent during
do-not-disturb. The words go through Google's Firebase, which has no other way around it. Without the two files below
everything else works, and the app doesn't offer notifications.

1. Make a project at https://console.firebase.google.com (free; Analytics isn't needed) and add an Android app with the
   package name `app.happymix.mobile`. Download `google-services.json`.
2. Save its text as the repository variable `GOOGLE_SERVICES_JSON` (Settings > Secrets and variables > Actions > Variables)
   and build the APK again. For a build on your own computer put the file into this folder; git ignores it.
3. In Firebase: Project settings > Service accounts > Generate new private key. This file is a secret. Put it on the bot's
   server in base64 as `Firebase__ServiceAccount` and delete the file. In PowerShell:
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("path-to-the-key.json")) | Set-Clipboard`

## Sign-in

1. The app makes up a secret and opens `/phone/sign-in` in the browser with the secret's hash.
2. The person signs in with Discord as usual and allows the app. The page always asks.
3. `happymix://signed-in` brings back a code. It works once, for two minutes, and only with the secret.
4. The app swaps it at `POST /api/v1/phone/sign-in` for a token, sent as `Authorization: Bearer` and kept in Android's
   secure storage. The server saves only its hash and forgets it after 90 days without use, or on sign-out.
