# Wheely

A dashboard for a portrait-mounted phone on a motorcycle: navigation, calls and music, all usable with the handlebar buttons (**Up, Down, Enter, Back**). Touch works too. Android only; built with Expo Router and React Native.

## What it does

- **Navigation:** search (typed or by voice), Home and Work, pick on map, route preview, turn-by-turn with matching turn icons, speed-based zoom, auto reroute, pause and resume.
- **Calls:** call favourites and contacts, answer, decline and hang up from the bike. Back never ends a call.
- **Music:** play, pause, next and previous for whatever the phone is playing. Play from silence starts your preferred music app.
- **Dashboard basics:** click sounds for button presses, screen stays on, dark and light themes.

| Route | Screen |
| --- | --- |
| `/` | Where to? / Home / Work / Call someone?, music controls, More |
| `/navigation` | Search, map pick, route preview and the ride |
| `/more` | Call someone?, Update Home, Update Work, Settings |
| `/contacts` | Last contacted, favourites, find a contact |
| `/settings` | Display, audio, rerouting, music app, button sounds, controller |
| `/controller` | Bike button status, last button received, on-screen test pad |

## Builds

Builds are made with EAS (`eas.json`).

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

Before each new preview, raise `version` in `app.json` and `package.json`. EAS raises the Android build number itself. Settings shows both.

`EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` must be set in the EAS `development` environment (both profiles use it) and in your shell for local runs. The key needs Routes API, Places API (New) and Maps SDK for Android; snapping map pins also uses the Roads API.

### Expo Go

`npm run go:tunnel` runs the screens in Expo Go with the on-screen test pad. Bike buttons, real calls, music control, click sounds and voice search need a real build.

## First-time setup on the phone

1. **Bike buttons:** run Honda RoadSync once after ignition-on, then force-stop it. The bike forgets the button setup at ignition-off.
2. **Calls:** Call someone? → **Set up bike calls**, then allow phone access and "Display over other apps".
3. **Option greyed out?** For apps installed from an APK, open Wheely's app info → ⋮ → **Allow restricted settings**.
4. **Music:** the first Play asks which app to use. Change it later in Settings → Music app.

## Bike buttons

A Honda H'ness sends its buttons over its own Bluetooth service, not as a keyboard. `modules/wheely-bike-buttons` only listens for them.

| Button | Action |
| --- | --- |
| Up / Down | Move the highlight |
| Right | Enter |
| Left | Back |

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

- Spoken turn directions (the speaker button and voice wake word are toggles only).
- Setting up the bike buttons without RoadSync.
- Helmet Audio volume is a placeholder.

A Play Store release also needs a call log permission declaration; see "Before any public release" in `AGENTS.md`.
