# HappyMix for Android

The members' part of HappyMix as an app: Home, events, votes, this week's hours, groups, the calendar and parcels. Expo
and React Native. Admin pages, settings, stats and starting events or votes are on the site, which the app opens.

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
as the site. It is signed with Expo's public test key. Make a key of your own before giving the app to members: Android
installs updates only when they are signed with the same key, and anyone can sign with the test one.

## Sign-in

1. The app makes up a secret and opens `/phone/sign-in` in the browser with the secret's hash.
2. The person signs in with Discord as usual and allows the app. The page always asks.
3. `happymix://signed-in` brings back a code. It works once, for two minutes, and only with the secret.
4. The app swaps it at `POST /api/v1/phone/sign-in` for a token, sent as `Authorization: Bearer` and kept in Android's
   secure storage. The server saves only its hash and forgets it after 90 days without use, or on sign-out.
