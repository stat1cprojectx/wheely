# AGENTS.md

Short handoff for Wheely.

## Efficiency Rules
- Keep final summaries to 3–5 concise bullet points (files changed, what to run, status).
- Do not run full native builds (`expo run:android`) or full bundle exports (`expo export`) unless I explicitly ask. Use `npm run typecheck` to verify changes.
- Only read files you actually need to edit; don't scan unrelated directories.
- Do not commit unless I ask.

## Tech stack & build setup
- Expo SDK 58.1.4, React Native 0.88.2, React 19.3.0, Expo Router, TypeScript.
- Zustand + AsyncStorage for state/saved places; `@maplibre/maplibre-react-native` (default map, dev build only), `react-native-maps` (Expo Go raster fallback), `react-native-svg`, `@expo/vector-icons`, Google fonts.
- Design tokens: `design/DESIGN.md` (dark/light palettes, 4/8/12/16/24px spacing, Lexend / Atkinson Hyperlegible / Geist Mono, unified-curve radii).
- Commands: `npm start` / `npm run go` for Expo Go UI; `npm run android` dev build required for BLE HID; `npm run typecheck`; `npx expo export --platform android`.
- Input: `expo-key-event` → `src/input/keyMap.ts` → `src/input/ControllerProvider.tsx`; focus scopes via `src/input/useFocusScope.ts`; on-screen test pad for Expo Go.
- Native key bridge pauses while `textEditing` is true so controller keys do not steal focus/keys from `TextInput`.
- Expo Go must not import `expo-key-event`; native map module is loaded only when needed. Plain `expo start` opens a dev-client URL that Expo Go cannot use.

## Current map/routing stack
- Default surface `src/components/MapLibreMap.tsx`: MapLibre Native + OpenFreeMap vector styles (`dark` / `positron`), keyless, no Google/CARTO; config plugin is in `app.json`, requires a dev build.
- Expo Go fallback `src/components/RealMap.tsx`: `react-native-maps` 1.29.11, `mapType="none"` + `UrlTile` OSM raster via `tile.openstreetmap.de` (keyless, light-only; avoids `tile.openstreetmap.org` app blocking).
- Optional Google surface via `src/components/MapSurface.tsx` / `GoogleMapView.tsx` when `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is set; otherwise dormant. Default path needs no Google key.
- Search: Nominatim via `src/services/routing.ts` (`limit=8`, descriptive User-Agent, location bias). Routing: OSRM route geometry, steps, ETA/distance.
- Position/course: `src/services/location.ts` (`Accuracy.Highest`, `timeInterval: 1000`, `distanceInterval: 5`, `watchHeading` compass fallback).
- Active camera: MapLibre `easeTo` / `fitBounds` (OpenFreeMap) and `animateCamera` (Expo Go fallback) drive the same follow/tilt/look-ahead behavior. Heading snaps to the projected OSRM route tangent while on-route; GPS course/compass is fallback. The rider is a flat geographic arrow polygon, and covered route is muted while only the untraveled route stays blue.
- Public Nominatim/OSRM endpoints are rate-limited; internet is required for search/routing.

## What is built and working
- Screens: `/`, `/navigation`, `/more`, `/settings`, `/controller`; all controllable with Up / Down / Enter / Back and touch.
- Landing: live map, full-screen destination search (search field, Home/Work, results only) with immediate keyboard focus; dock, quick actions, recent media, AI/More hidden while searching. Search uses a direct `TextInput`; the map stays mounted but is visually hidden/pointer-events-disabled while search is open. An automatic blur/refocus cycle works around Expo Go Android initial-focus keystroke loss.
- Route preview: full OSRM polyline, ETA/distance, large START.
- Active nav: follow, rotate/tilt camera, flat rider arrow, turn banner, distance-to-turn, compact bottom HUD with ETA/duration/covered/remaining/speed beside an icon-only red EXIT, pan/pinch pause + RECENTER. Active media card drops artwork and uses smaller type/controls.
- Simulate Ride advances the flat arrow along OSRM geometry at 12 m/s; reaching the destination auto-completes the ride, hides EXIT, and returns to landing.
- No mock Android status strip; Android supplies battery/network/time.
- `npm run typecheck` passes; `npx expo export --platform android` passed after the MapLibre integration.

## Known issues / next exact tasks
- Dev build needed for the full dark/light OpenFreeMap map: run `npm run android` once after adding `@maplibre/maplibre-react-native`; Expo Go uses the light-only `RealMap` fallback (`tile.openstreetmap.de`).
- Validate road snapping, flat-arrow pitch, traveled-route graying, and auto-arrival with desk compass + Simulate Ride; true GPS course/road alignment needs an outdoor ride test.
- Destination search intentionally hides the dock, quick actions, recent media, AI, and More; keep it limited to the search field, close button, Home/Work shortcuts, and results. If initial typing regresses on Expo Go, re-check the blur/refocus timing in `DestinationOverlay.tsx` and the hidden-but-mounted map in `app/index.tsx`.
- Remaining placeholders: voice guidance, media/calls/Ask AI/Donate; production should replace public Nominatim/OSRM endpoints with a keyed/self-hosted provider.
