# Wheely

An Android Auto-style cockpit for a portrait-mounted phone on a motorcycle. Built with Expo Router + React Native, using the tokens in `design/DESIGN.md` (dark/light palettes, 4/8/12px spacing, Lexend / Atkinson Hyperlegible / Geist Mono, unified-curve radii).

The whole UI is controllable with the four bike buttons: **Up, Down, Enter, Back**. Touch works too.

## Screens

| Route | What it is |
| --- | --- |
| `/` | Landing dashboard — idle map, Where to? / Home / Work / Call, recent media, Ask AI + More dock |
| `/navigation` | Active route — turn banner, route HUD (ETA / distance / arrival / speed), media transport, Stop |
| `/more` | Six-row menu — Ask AI, Phone, Home, Office, Settings, Donate |
| `/settings` | Theme, Helmet Audio, Voice Wake Word, Visor Contrast, Units, Controller |
| `/controller` | HID listening status, last key received, on-screen test pad, key map |

## Run it

```bash
npm install
npm start                    # same as: npx expo start --go
                             # Expo Go: UI + on-screen test pad work here
npm run dev                  # development-build QR (requires npm run android first)
npm run android              # dev build: required for BLE HID keyboard input
```

`expo-dev-client` is installed (needed for HID input), so plain `npx expo start` produces a `wheely://` development-build link that Expo Go cannot open. Always use `--go` for Expo Go.

If you ever land on a white splash with only the app name, the root layout no longer blocks on font loading and hides the splash after the first render. A fatal render error is shown on-device and logged to the terminal as `[Wheely] fatal render error:`.

If the terminal shows **no bundle log at all** after scanning (`Android Bundled ...`), the phone never reached Metro. Use `npm run go:tunnel`, or make sure phone and PC are on the same Wi‑Fi with no client isolation/VPN blocking port 8081. The first line to appear should be `[Wheely] app/_layout module evaluated`.

`npm run typecheck` and `npx expo export --platform android` both pass.

### Why a dev build is needed for the bike buttons

The controller identifies as a **BLE HID keyboard**. Android key events are read with [`expo-key-event`](https://www.npmjs.com/package/expo-key-event), which is a native module and is not available in Expo Go. In Expo Go the app boots normally, hides the HID bridge, and you can still test everything with the on-screen pad (Settings → Controller → **On-screen test pad**).

With a dev build (`npx expo run:android`), pair the remote in Android Bluetooth settings, then go to Settings → Controller. Press a bike button and the **Last key received** field should show one of:

| Bike button | Key code received |
| --- | --- |
| Up | `ArrowUp` (Android key 19) |
| Down | `ArrowDown` (Android key 20) |
| Enter | `Enter` (Android key 66) |
| Back | `Escape` (Android key 111) |

If your remote sends something different (e.g. `KeyW` / `KeyS`), add the key to `KEY_MAP` in `src/input/keyMap.ts`.

## How the four buttons stay useful everywhere

`src/input/ControllerProvider.tsx` receives button events from HID (or the simulator) and routes them to the **highest-priority focus scope**. Every screen calls `useFocusScope(...)` with its own ordered list of focusable ids and its own `onEnter` / `onBack` / `onMove` handlers:

- `Up` / `Down` move through that screen's order and wrap around.
- `Enter` runs the action for the currently highlighted item.
- `Back` is consumed by the topmost scope (overlays close first, otherwise the screen navigates back).
- Overlays register at priority `10`, so destination search and the assistant take over the buttons while open.
- Settings → Helmet Audio has a mode: `Enter` enters volume mode, then `Up`/`Down` change volume and `Back` leaves the mode.

The highlighted item gets a 3px primary-colour ring, a glow, and a haptic tick on each button press. Touching an item focuses it before pressing it, so touch and HID share one selection model.

## Google Maps

By default the app draws a design-matched vector map (`src/components/VectorMap.tsx`) with the same dark/light streets, park, route halo, and navigation puck as the design files. To switch to real Google Maps:

1. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=...`.
2. Add the same key to `app.json` so the native Android map can use it:

```json
"android": {
  "config": {
    "googleMaps": { "apiKey": "YOUR_KEY_HERE" }
  }
}
```

3. Rebuild the dev build (`npx expo run:android`).

`src/components/MapSurface.tsx` picks the native Google map when the env key exists, otherwise the vector map. `GoogleMapView.tsx` applies dark/light custom map styles so the Google surface matches the Wheely palette.

## Things that are intentionally placeholders

- ETA, distance, speed, turn instruction, weather, media track, and contacts are static design values. No routing/weather/media APIs are wired yet.
- Home / Work / Office / Coffee start a mock navigation screen; no Google Directions call is made yet.
- Recenter, voice guidance, prev/next track, Ask AI, Donate, and calls are UI-only (the call/donate/AI states show a compact status overlay).
- Light mode is implemented for every screen, including the map.

Drop more suggestions and I'll extend this.
