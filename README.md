# Wheely

An Android Auto-style cockpit for a portrait-mounted phone on a motorcycle. Built with Expo Router + React Native, using the tokens in `design/DESIGN.md` (dark/light palettes, 4/8/12px spacing, Lexend / Atkinson Hyperlegible / Geist Mono, unified-curve radii).

The whole UI is controllable with the four bike buttons: **Up, Down, Enter, Back**. Touch works too.

## Screens

| Route | What it is |
| --- | --- |
| `/` | Landing dashboard — heading-aware live-location map, Where to? / Home / Work / Call, recent media, More button |
| `/navigation` | Route preview (full route + START) then active turn-by-turn — pitched/rotated camera, turn banner, ETA / distance / speed, EXIT |
| `/more` | Phone, Update Home, Update Work, Settings |
| `/contacts` | Recent Contacts — last called, up to 5 favourites, find a phone contact |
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

The proper map needs a dev build: `src/components/MapLibreMap.tsx` uses MapLibre Native with keyless OpenFreeMap vector tiles and does not run in Expo Go. Expo Go still works for UI/controller testing with a light-only keyless OSM raster fallback in `src/components/RealMap.tsx` (`tile.openstreetmap.de`, not the rate-limited `tile.openstreetmap.org`). Rebuild with `npm run android` after adding a native module.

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
- Overlays register at priority `10`, so destination search and the contact picker take over the buttons while open.
- In destination search, `Enter` on the empty search field focuses it for touch/keyboard typing, then submits the first result once a query exists. `Home` and `Work` can be saved once and used without typing.
- Opening destination search takes over the whole screen: the search field, close button, Home/Work shortcuts (while the query is empty), and search results are the only visible controls. The landing quick actions, recent media card and More button are all unmounted, and the landing focus order is emptied so bike buttons only address search. Home/Work give way to result rows while typing.
- On the route preview, `Enter` on **START** begins active navigation; on the active screen, **EXIT** stops it and **RECENTER** appears whenever a pan/pinch breaks follow mode.
- The **SIM** control toggles Simulate Ride without leaving the focus model.
- Settings → Helmet Audio has a mode: `Enter` enters volume mode, then `Up`/`Down` change volume and `Back` leaves the mode.

The highlighted item gets a 3px primary-colour ring, a glow, and a haptic tick on each button press. Touching an item focuses it before pressing it, so touch and HID share one selection model.

## Navigation data (keyless by default)

- `expo-location` provides the current position and live GPS updates (speed included) after foreground permission. Updates use `Accuracy.Highest` with a 1 s / 5 m interval so heading and speed react quickly.
- Place search uses Google Places (New) when `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is set, otherwise [Nominatim](https://nominatim.org/) (`https://nominatim.openstreetmap.org`) with a descriptive `User-Agent`, location bias, and up to eight results.
- Routes and turn steps come from the Google Routes API when keyed (two-wheeler, traffic-aware; enable "Routes API" for the key), otherwise [OSRM](https://project-osrm.org/) (`https://router.project-osrm.org`) with alternatives and maneuver instructions. Public endpoints are rate-limited.
- Destination search includes a voice row below the input (Android speech recognition, `en-IN`); in Expo Go it shows a dev-build notice, and native/dev builds can route to a Bluetooth intercom mic via SCO.
- The default map is MapLibre Native (`@maplibre/maplibre-react-native`) with OpenFreeMap's open-source vector styles: `dark` in the dark theme and `positron` in light. No Google or CARTO key, no watermark, and attribution stays visible. Route halo, destination pin, and the navigation puck follow `design/DESIGN.md`.
- Home and Work are stored locally with AsyncStorage via Zustand; tapping an unset shortcut opens search and saves the chosen place.
- Selecting a destination shows a **route preview**: the whole route polyline is framed, with total ETA/distance and a large START button.
- START switches to **active navigation**: the native camera smoothly animates to the GPS position, rotates to the rider's bearing/course, tilts to ~52°, zooms to 18, and biases its center ~55 m ahead so the puck sits lower-center with the road ahead visible. A fixed screen-space arrow marks the heading.
- Heading has three sources in priority order: GPS course while moving, then the device compass when stationary or without a course, then the route tangent (with a north-up fallback) if neither is usable.
- The next turn banner advances from cumulative route-step distances, with a live distance-to-turn countdown. Remaining distance/ETA and speed update continuously.
- Any user pan or pinch (`onRegionChange` with `isGesture`, or `onPanDrag`) pauses auto-follow and reveals a large RECENTER button.

### Map engine check

MapLibre Native gives us `bearing` / `pitch` camera stops and `easeTo` / `fitBounds` animations. The same heading chain drives the camera, and `onRegionIsChanging` exposes `userInteraction`, so a manual pan/pinch pauses follow and reveals RECENTER without reacting to app-driven moves.

CARTO's raster tiles began requiring a key on 25 Sep 2026 and otherwise served an "API KEY REQUIRED · carto.com/basemaps/apikey" image, and the public `tile.openstreetmap.org` server blocks app traffic that does not follow its tile usage policy. The default map now uses keyless OpenFreeMap styles. OpenFreeMap is free, open source, allows commercial use, needs no key or account, and its attribution is shown by MapLibre. MapLibre is native code: it runs in a dev build, not Expo Go, where the keyless OSM raster fallback (`react-native-maps` + `UrlTile` against `tile.openstreetmap.de`) is light-only. The Google surface remains optional and dormant unless a Google key is set. Compass fallbacks can be desk-checked (compass + Simulate Ride); true GPS course/road alignment needs an outdoor ride test.

### Simulate Ride

In active navigation, tap **SIM** (or focus it with the bike buttons). The puck is moved along the OSRM route geometry at a constant 12 m/s, deriving its bearing from each segment, so camera rotation, tilt, recenter, and turn-banner advancement can all be checked at your desk. Live GPS is suspended while the toggle is on; tap SIM again to resume real location.

These are public demo endpoints and are rate-limited. They are fine for a prototype, but a production app should use a hosted/geocoding provider with an API key and a usage agreement. An internet connection is required for search and routing; the map tiles and the last known position are the only things visible offline.

## Google Maps (optional)

By default the app draws the keyless OpenFreeMap map described above. The Google path below is a dormant legacy option; it is only used when a Google key is explicitly configured in a dev build. To switch to it:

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

`src/components/MapSurface.tsx` picks the Google map (also in Expo Go) when the env key exists; otherwise dev builds use `MapLibreMap.tsx` (OpenFreeMap) and Expo Go falls back to `RealMap.tsx` (OSM raster). All surfaces render the same live location, route, and destination from the open-source routing services. `GoogleMapView.tsx` keeps Google's default look and sizes the route by map zoom so road names sit inside it up close. Routes come from the Google Routes API when keyed, otherwise OSRM.

## Things that are intentionally placeholders

- Voice guidance is a UI toggle only; there are no spoken turn prompts yet.
- Media track, weather, and real call detection (incoming calls are simulated) are static/UI-only states.
- Prev/next track controls are visual placeholders; play/pause toggles local state.
- Light mode is implemented for every screen, including both map surfaces.

Drop more suggestions and I'll extend this.
