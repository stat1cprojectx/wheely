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
- Search: Google Places (New) first when `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is set (50-call session cap, cache, timeout, abort), Nominatim fallback via `src/services/routing.ts` (`limit=8`, descriptive User-Agent, location bias). Routing: Google Directions with live traffic + alternatives when keyed (separate 20-call cap, 2 min cache, 8 s timeout, abort, circuit breaker), otherwise OSRM `alternatives=true`; `chooseBestRide` picks the smoothest open-road route within ~60 s / 5% ETA of the fastest (intersection/step density + local/gully road penalty).
- Position/course: `src/services/location.ts` (`Accuracy.Highest`, `timeInterval: 1000`, `distanceInterval: 5`, `watchHeading` compass fallback).
- Active camera: MapLibre `easeTo` / `fitBounds` (OpenFreeMap) and `animateCamera` (Expo Go fallback) drive the same follow/tilt/look-ahead behavior. Speed-adaptive zoom via `src/services/camera.ts` (15–19 by speed, EMA-smoothed, frozen when panning) scales look-ahead from 40–130 m. Live navigation renders the blue rider arrow at the real GPS position/course (OSRM projected tangent only during Simulate Ride or when GPS course is unavailable); covered route is muted while only the untraveled route stays blue. Home/idle map zooms to ~18 with a blue GPS circle and no green start pin; the destination is always a red pin (larger circle on arrival).
- "Select destination on map" (search and preview): short tap on a named place (Google `onPoiClick` / MapLibre vector POI feature / throttled Nominatim `/reverse` via `identifyMapPlace` on Expo Go raster) or long-press pin confirmation commits the preview immediately (no blocking `/nearest` or `/reverse`); OSRM snaps the endpoint to the nearest road, name enrichment happens in the background, and the last-mile gap to the exact pin stays visible. Pick-mode map allows free pan/rotation; bottom-right blue dot recenters + auto-rotates to heading, compass above it locks north-up while following; manual gestures stop auto-follow and manual rotation unlocks north.
- Public Nominatim/OSRM endpoints are rate-limited; internet is required for search/routing.

## What is built and working
- Screens: `/`, `/navigation`, `/more`, `/settings`, `/controller`; all controllable with Up / Down / Enter / Back and touch.
- Landing (`/`): map-free three-section menu — `QuickActions` (Where to?, Home, Work, Call Alex) and `MediaCard variant="full"` (larger album art/title) take equal `flex: 1` sections; `Dock` (Ask AI / More) keeps its original size at the bottom. Home/Work open `/navigation` directly on the saved destination (or search with `saveAs` when unset); Where to? pushes `/navigation` with `openSearch=destination`.
- Destination search, map pick, and route preview all live on `/navigation`: full-screen search (search field, Home/Work, results only) with immediate keyboard focus and an automatic blur/refocus cycle around Expo Go Android initial-focus keystroke loss; `DestinationOverlay` uses a direct `TextInput`. Shared `src/components/RoutePreview.tsx` From/To card (start is "Current location" unless changed), full route polyline, ETA/distance, START/RESUME; START begins riding on the first tap, and Back/EXIT from active or arrived lands on the preview, then Back exits to `/` in exactly two presses. Origin search can pick Home/Work or a searched place; "Use current location" restores the device start. Changing the end mid-ride reroutes from the current road position.
- Active nav: follow, rotate/tilt camera, flat rider arrow, turn banner, distance-to-turn, compact bottom HUD with ETA/duration/covered/remaining/speed beside an icon-only red EXIT, pan/pinch pause + RECENTER. Continuous off-route detection (>70 m for 3 s) recalculates from live GPS every ~15 s/30 m and surfaces an OFF ROUTE card with FOLLOW / IGNORE (45 s snooze, monitoring never stops; direct-distance arrival still opens the normal arrived screen). Back/EXIT pauses on the preview with traveled gray / remaining blue; START resumes from that progress.
- Arrival stays on screen: big red destination pin plus the rider marker on the road (last-mile gap shown in meters), full route muted, and two actions — "I'VE ARRIVED" exits to landing, "SEARCH AGAIN" opens destination search. Back/EXIT from arrived goes to the completed preview (gray route, SEARCH AGAIN); Back from that preview exits. Back from search returns to whichever screen opened it.
- Simulate Ride advances the flat arrow along OSRM geometry at 12 m/s; reaching the destination switches to the arrived screen without auto-exiting.
- No mock Android status strip; Android supplies battery/network/time.
- `npm run typecheck` passes; `npx expo export --platform android` passed after the MapLibre integration.

## Known issues / next exact tasks
- Dev build needed for the full dark/light OpenFreeMap map: run `npm run android` once after adding `@maplibre/maplibre-react-native`; Expo Go uses the light-only `RealMap` fallback (`tile.openstreetmap.de`).
- Validate road snapping, flat-arrow pitch, traveled-route graying, pause/resume, and the arrived → search → back loop with desk compass + Simulate Ride; true GPS course/road alignment needs an outdoor ride test.
- Destination/origin search intentionally hides the dock, recent media, AI, and More; keep it limited to the search field, close button, current-location option (origin only), Home/Work shortcuts, and results. If initial typing regresses on Expo Go, re-check the blur/refocus timing in `DestinationOverlay.tsx`.
- Remaining placeholders: voice guidance, media/calls/Ask AI/Donate; production should replace public Nominatim/OSRM endpoints with a keyed/self-hosted provider.
