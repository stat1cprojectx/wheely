# AGENTS.md

Short handoff for Wheely.

## Tech stack & build setup
- Expo SDK 58.1.4, React Native 0.88.2, React 19.3.0, Expo Router, TypeScript.
- Zustand + AsyncStorage for state/saved places; `react-native-svg`, `@expo/vector-icons`, Google fonts.
- Design tokens: `design/DESIGN.md` (dark/light palettes, 4/8/12/16/24px spacing, Lexend / Atkinson Hyperlegible / Geist Mono, unified-curve radii).
- Commands: `npm start` / `npm run go` for Expo Go UI; `npm run android` dev build required for BLE HID; `npm run typecheck`; `npx expo export --platform android`.
- Input: `expo-key-event` → `src/input/keyMap.ts` → `src/input/ControllerProvider.tsx`; focus scopes via `src/input/useFocusScope.ts`; on-screen test pad for Expo Go.
- Expo Go must not import `expo-key-event`; native map module is loaded only when needed. Plain `expo start` opens a dev-client URL that Expo Go cannot use.

## Current map/routing stack
- `react-native-maps` 1.29.11. Default surface `src/components/RealMap.tsx` uses `mapType="none"` + `UrlTile` CARTO/OSM tiles.
- Optional Google surface via `src/components/MapSurface.tsx` / `GoogleMapView.tsx` when `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is set. Default path needs no Google key.
- Search: Nominatim via `src/services/routing.ts` (`limit=8`, descriptive User-Agent, location bias). Routing: OSRM route geometry, steps, ETA/distance.
- Position/course: `src/services/location.ts` (`Accuracy.Highest`, `timeInterval: 1000`, `distanceInterval: 5`, `watchHeading` compass fallback).
- Active camera: `Camera.heading` / `Camera.pitch` + `animateCamera`; heading source is GPS course → compass → OSRM route tangent/fallback.
- Public Nominatim/OSRM endpoints are rate-limited; internet is required for search/routing.

## What is built and working
- Screens: `/`, `/navigation`, `/more`, `/settings`, `/controller`; all controllable with Up / Down / Enter / Back and touch.
- Landing: live map, full-content destination search overlay with immediate keyboard focus, larger results list, quick actions hidden while searching; dock / Recent media / AI / More behavior unchanged.
- Route preview: full OSRM polyline, ETA/distance, large START.
- Active nav: follow, rotate/tilt camera, rider puck/arrow, turn banner, distance-to-turn, remaining distance/ETA/speed, EXIT, pan/pinch pause + RECENTER.
- Simulate Ride advances a marker along OSRM geometry at 12 m/s for desk testing.
- No mock Android status strip; Android supplies battery/network/time.
- `npm run typecheck` and `npx expo export --platform android` pass with current edits.

## Known issues / next exact tasks
- Working tree is dirty/uncommitted: `app/index.tsx`, `app/navigation.tsx`, `src/components/DestinationOverlay.tsx`, `src/components/RealMap.tsx`, `src/services/location.ts`, `src/services/routing.ts`. Last commit: `94edb77`. `package.json` / lockfile are clean.
- Verify on device/dev build that `mapType="none"` removes the “API key required” watermark. If it persists, investigate the native Google base layer/provider; next fallback is MapLibre/custom renderer.
- Validate heading behavior: desk compass + Simulate Ride can check UI/camera; true GPS course/road alignment needs an outdoor ride test.
- Do not change current dock / Recent media / AI / More keyboard behavior.
- Update `README.md` for latest search overlay, quick-action hiding, heading fallbacks, and watermark fix.
- Re-run typecheck/export, then commit the six dirty files.
- Remaining placeholders: voice guidance, media/calls/Ask AI/Donate; production should replace public Nominatim/OSRM endpoints.
