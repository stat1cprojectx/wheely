# Wheely

A dashboard for a portrait-mounted phone on a motorcycle: navigation, calls and music, all usable with the handlebar buttons (**Up, Down, Enter, Back**). Touch works too. Android only; built with Expo Router and React Native.

Current version: **0.18.0 (Preview 18)**, a prototype road-tested on a Honda H'ness and a Nothing Phone 2.

## What it does

- **Navigation:** search (typed or by voice), Home, Work and any number of saved places, pick on map, route preview, turn-by-turn with matching turn icons, speed-based zoom, auto reroute, pause and resume.
- **Saved places:** More → Update Saved Places adds, renames and deletes them. "Where to?" lists them A–Z after Home and Work.
- **Calls:** call favourites and contacts, answer, decline and hang up from the bike. Back never ends a call.
- **Music:** play, pause, next and previous for whatever the phone is playing. Play from silence starts your preferred music app. The music card shows the song and artist over the album cover, and More has a media volume slider.
- **Dashboard basics:** click sounds for button presses, screen stays on, dark and light themes, and a theme coloured from the album cover.
- **Bike log:** Settings → Controller → Share bike log records link drops and button presses, for tracing missed or slow presses.

| Route | Screen |
| --- | --- |
| `/` | Where to?, Call someone?, music, More |
| `/navigation` | Search (with Home, Work and saved places), map pick, route preview and the ride |
| `/more` | Volume and Settings, with Update Home, Work and Saved Places from the main menu, or Call someone? from the navigation screen |
| `/contacts` | Last contacted, favourites, find a contact |
| `/settings` | Display, audio, rerouting, music app, button sounds, controller |
| `/controller` | Bike button status, last button received, on-screen test pad |

## Builds

Builds are made with EAS (`eas.json`). When the EAS free builds run out, run the **Android preview** workflow on GitHub Actions instead.

| Profile | Use |
| --- | --- |
| `preview` | Standalone app for riding. Every change needs a new build. |
| `development` | Loads JavaScript from your computer, so most fixes show up live. |

```bash
npm install
npm run typecheck
npx eas-cli build -p android --profile preview --message "Preview N"
npx eas-cli build -p android --profile development
npx expo start --dev-client --tunnel   # serves a development build
```

Before each new preview, raise `version` in `app.json`, `package.json` and `package-lock.json`. EAS raises the Android build number itself. Settings shows both.

`EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` must be set in the EAS `development` environment (both profiles use it) and in your shell for local runs; `app.config.js` adds it to the Android manifest. The key needs Routes API, Places API (New) and Maps SDK for Android; snapping map pins also uses the Roads API.

### Expo Go

`npm run go:tunnel` runs the screens in Expo Go with the on-screen test pad. Bike buttons, real calls, music control, click sounds and voice search need a real build.

## First-time setup on the phone

1. **Bike buttons:** pair `HONDA BTU` in Android's Bluetooth settings, then open Wheely; it sets the buttons up itself. If RoadSync was paired before, uninstall or force-stop it, forget `HONDA BTU` and pair again. Settings → Controller → BIKE SETUP should say "Ready".
2. **Calls:** Call someone? → **Set up bike calls**, then allow phone access and "Display over other apps".
3. **Music:** the first Play asks which app to use. Change it later in Settings → Music app.
4. **Song names and covers:** Settings → **Song names**, then turn on notification access for Wheely.

### Installing the APK

- **Play Protect blocks the install?** In some countries it blocks APKs that declare notification access. Install with `adb install -r <file>.apk`, or pause Play Protect scanning for the install and turn it back on.
- **A permission switch is greyed out?** Open Wheely's app info → ⋮ → **Allow restricted settings**.
- Install updates over the old app. Uninstalling loses saved places and favourites.

## Bike buttons

A Honda H'ness sends its buttons over its own Bluetooth service, not as a keyboard. `modules/wheely-bike-buttons` pairs, registers with the bike and sets the buttons up after every ignition-on, so Honda RoadSync is not needed. It has only been tried on an H'ness.

| Button | Action |
| --- | --- |
| Up / Down | Move the highlight |
| Right | Enter |
| Left | Back |

The bike can switch to its own screen, which stops the buttons reaching the phone. From 0.14.0 Wheely asks for them back by itself (`src/input/bikeScreen.ts`; not yet tried on the bike).

Bluetooth keyboard-style remotes are also mapped (`src/input/keyMap.ts`) but have not been tried on a phone. Each screen declares its own button order with `useFocusScope`; `src/input/ControllerProvider.tsx` routes presses and handles the call buttons.

## Code layout

| Path | Contents |
| --- | --- |
| `app/` | Screens |
| `src/components/`, `src/services/`, `src/store/` | UI, routing/location/media/phone logic, state |
| `modules/` | Local Android modules: bike buttons, Bluetooth mic, phone calls, music and sounds, screen-on |
| `assets/sounds/` | `move`, `select` and `back` click sounds (`.ogg`) |
| `design/` | Design tokens (`DESIGN.md`) and mockups |
| `AGENTS.md` | Detailed handoff notes: decisions, test results, what is next |

## Maps and services

Google maps, search and two-wheeler routes are used when the key is set. Without it: OpenFreeMap tiles (OpenStreetMap raster in Expo Go), Nominatim search and OSRM car routes. Those public endpoints are rate-limited and fine only for a prototype. Search and routing need internet.

## Not built yet

- Spoken turn directions (the speaker button is a toggle only).
- Spoken button names, screen timeout choices and use with the screen off.
- Long press actions for the bike buttons.

A Play Store release also needs a call log permission declaration; see "Before any public release" in `AGENTS.md`.
