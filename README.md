# Wheely

An Android Auto-style cockpit for a portrait-mounted phone on a motorcycle. Built with Expo Router + React Native, using the tokens in `design/DESIGN.md` (dark/light palettes, 4/8/12px spacing, Lexend / Atkinson Hyperlegible / Geist Mono, unified-curve radii).

The whole UI is controllable with the four bike buttons: **Up, Down, Enter, Back**. Touch works too.

## Screens

| Route | What it is |
| --- | --- |
| `/` | Landing dashboard — heading-aware live-location map, Where to? / Home / Work / Call, recent media, Ask AI + More dock |
| `/navigation` | Route preview (full route + START) then active turn-by-turn — pitched/rotated camera, turn banner, ETA / distance / speed, EXIT |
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
- In destination search, `Enter` on the empty search field focuses it for touch/keyboard typing, then submits the first result once a query exists. `Home` and `Work` can be saved once and used without typing.
- Opening destination search takes over the whole screen, focuses the input immediately, unmounts the landing quick actions, and empties the landing focus order so the bike buttons only address the search field, results, and close control. Home/Work shortcuts stay available while the query is empty and give way to larger result rows while typing.
- On the route preview, `Enter` on **START** begins active navigation; on the active screen, **EXIT** stops it and **RECENTER** appears whenever a pan/pinch breaks follow mode.
- The **SIM** control toggles Simulate Ride without leaving the focus model.
- Settings → Helmet Audio has a mode: `Enter` enters volume mode, then `Up`/`Down` change volume and `Back` leaves the mode.

The highlighted item gets a 3px primary-colour ring, a glow, and a haptic tick on each button press. Touching an item focuses it before pressing it, so touch and HID share one selection model.

## Navigation data (no Google key needed)

- `expo-location` provides the current position and live GPS updates (speed included) after foreground permission. Updates use `Accuracy.Highest` with a 1 s / 5 m interval so heading and speed react quickly.
- Place search uses [Nominatim](https://nominatim.org/) (`https://nominatim.openstreetmap.org`) with a descriptive `User-Agent`, a location bias, and up to eight results.
- Routes and turn steps come from [OSRM](https://project-osrm.org/) (`https://router.project-osrm.org`), including distance, duration, geometry, and maneuver instructions.
- The default map is `react-native-maps` with `mapType="none"` and CARTO dark/light OSM tiles via `UrlTile`; with the native Google base layer disabled, the "API key required" watermark is no longer drawn. Light/dark palettes, route halo, destination pin, and the navigation puck follow `design/DESIGN.md`.
- Home and Work are stored locally with AsyncStorage via Zustand; tapping an unset shortcut opens search and saves the chosen place.
- Selecting a destination shows a **route preview**: the whole OSRM polyline is framed, with total ETA/distance and a large START button.
- START switches to **active navigation**: the native camera smoothly animates to the GPS position, rotates to the rider's bearing/course, tilts to ~52°, zooms to 18, and biases its center ~55 m ahead so the puck sits lower-center with the road ahead visible. A fixed arrow marks the heading.
- Heading has three sources in priority order: GPS course while moving, then the device compass when stationary or without a course, then the OSRM route tangent (with a north-up fallback) if neither is usable. The landing map also rotates to the device/route heading once a signal exists, staying north-up otherwise.
- The next turn banner advances when the live (or simulated) position comes within 30 m of each OSRM step coordinate, with a live distance-to-turn countdown. Remaining distance/ETA and speed update continuously.
- Any user pan or pinch (`onRegionChange` with `isGesture`, or `onPanDrag`) pauses auto-follow and reveals a large RECENTER button.

### Map engine check

`react-native-maps` 1.29.11 already supports what this needs natively: `Camera.heading` and `Camera.pitch`, plus `animateCamera(camera, { duration })` for smooth interpolation. `onRegionChange` reports `details.isGesture` on Google Maps (the Android provider), so manual gestures can be separated from app-driven camera moves. No MapLibre switch is necessary; both the OSM/CARTO surface and the optional Google surface use the same camera controller.

The default surface sets `mapType="none"` so no native Google basemap is requested and no "API key required" watermark should appear over the CARTO tiles. Confirm on a device/dev build; if the watermark persists, check the native map provider before falling back to MapLibre or a custom renderer. Compass fallbacks can be checked at a desk (compass + Simulate Ride); true GPS course/road alignment needs an outdoor ride test.

### Simulate Ride

In active navigation, tap **SIM** (or focus it with the bike buttons). The puck is moved along the OSRM route geometry at a constant 12 m/s, deriving its bearing from each segment, so camera rotation, tilt, recenter, and turn-banner advancement can all be checked at your desk. Live GPS is suspended while the toggle is on; tap SIM again to resume real location.

These are public demo endpoints and are rate-limited. They are fine for a prototype, but a production app should use a hosted/geocoding provider with an API key and a usage agreement. An internet connection is required for search and routing; the map tiles and the last known position are the only things visible offline.

## Google Maps (optional)

By default the app draws the real OSM/CARTO map described above. To switch the map surface to Google Maps:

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

`src/components/MapSurface.tsx` picks the native Google map when the env key exists, otherwise the OSM/CARTO map. Both surfaces render the same live location, route, and destination from the open-source routing services. `GoogleMapView.tsx` applies dark/light custom map styles so the Google surface matches the Wheely palette. Google Directions is not used; the route still comes from OSRM.

## Things that are intentionally placeholders

- Voice guidance is a UI toggle only; there are no spoken turn prompts yet.
- Media track, weather, contacts, Ask AI, Donate, and calls are static/UI-only states.
- Prev/next track controls are visual placeholders; play/pause toggles local state.
- Light mode is implemented for every screen, including both map surfaces.

Drop more suggestions and I'll extend this.
