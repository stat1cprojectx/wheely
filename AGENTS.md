# AGENTS.md

Short handoff for Wheely: an Android motorcycle dashboard (navigation, calls, music) driven by the bike's Up / Down / Enter / Back buttons and by touch.

## Efficiency Rules
- Keep final summaries to 3–5 concise bullet points (files changed, what to run, status).
- Do not run full native builds (`expo run:android`) or full bundle exports (`expo export`) unless I explicitly ask. Use `npm run typecheck` to verify changes.
- Only read files you actually need to edit; don't scan unrelated directories.
- Use subagents when they save context (broad searches, independent jobs), not for small focused fixes.
- Do not commit unless I ask.
- Ask me followup questions if something requires clarity

## Where things stand
- Latest: **Preview 10** (0.10.0, Android build 10, EAS `e5cc7191-7088-457c-b08c-6feb7d663433`): wider music buttons and bigger song text on landing. Not yet reported on by the rider.
- **Trip tests still open (remind the rider):**
  1. A new trip right after exiting one starts where they are.
  2. FOLLOW is highlighted as soon as the off-route card appears (Auto reroute off).
  3. IGNORE ends the ride, and START routes from the current position.
  4. START after leaving the shown route also gets a new route.
- Passed on Preview 8/9: PLAY SONGS on landing; song, artist and cover on landing and map screens; volume slider and Back out of it; Call row in More only during a trip; Play with the music app closed (Spotify flashes up, then Wheely returns); pause/resume/next/previous; music after a call; no click delay; Preview 9 landing layout ("everything looks nice").
- Passed earlier: calls (incl. during a ride) and headset audio (6); turn icons, screen stays on, low-speed zoom, stop tuning it (4); yellow highlight, smooth arrow, out-and-back route, auto reroute setting, two-wheeler routes (3); 2-press Back, Update Home/Work, map pick, light theme, transitions, map layout, ride bar, media and call cards.
- Never confirmed on a device: START from a chosen origin, zoom-based route width/border, route notice, BLE HID keyboard remotes, Bluetooth mic routing.
- `assets/logo/logo wheely 1.png` was added by the rider; not committed or wired up (no instruction yet).

## Next
1. Trip tests above, plus whatever Preview 10 turns up.
2. Later, when the rider asks: stage 2 bike button pairing, spoken turn directions.

## Build and release
- Expo SDK 58.1.4, React Native 0.88.2, React 19.3.0, Expo Router, TypeScript; Zustand + AsyncStorage; `react-native-maps` (Google), `@maplibre/maplibre-react-native` (keyless dev build), `react-native-svg`, `@expo/vector-icons`, Google fonts.
- Dev environment: GitHub Codespace. The rider road-tests the standalone EAS `preview` build (JS bundled; every change needs a new build). `development` + `npx expo start --dev-client --tunnel` is for live fixes; each install replaces the other. Expo Go (`npm run go:tunnel`, after `npx expo login --no-browser`) works for UI only.
- Build (ask first): bump `version` in `app.json`, `package.json` and `package-lock.json`, `npm run typecheck`, then `npx eas-cli build -p android --profile preview --message "Preview N" --non-interactive --no-wait`. Watch with `eas-cli build:view <id> --json` in a background shell; `build:cancel <id>` stops one. EAS uploads the working tree and auto-increments the Android build number. Builds have taken from a few minutes to over three hours.
- No Android SDK or Kotlin compiler here: native changes first compile on EAS.
- Versions: 0.x while testing; 0.4.0–0.10.0 are "Preview 4"–"Preview 10" (5 calls, 7 music and sounds, 8 trip fixes, 9 bigger landing media and Home/Work in search). Settings shows `buildLabel()` from `src/config/buildInfo.ts`.
- Keep `enableMinifyInReleaseBuilds: false` (R8 crashed on launch, `WorkDatabase`). `expo-build-properties` in `app.json` also limits builds to `arm64-v8a`.
- `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is set in the Codespace and in the EAS `development` environment (used by both profiles); `app.config.js` puts it in the manifest. It needs Routes API, Places API (New) and Maps SDK for Android.
- **Play Protect blocks the APK install** ("App blocked to protect your device") because the app declares notification access; the rider gets past it. Expect it on every build; don't uninstall to update (saved places would be lost).
- APK installs also need App info → ⋮ → "Allow restricted settings" before "Display over other apps" or "Notification access" can be switched on.

## Input
- `expo-key-event` → `src/input/keyMap.ts` → `src/input/ControllerProvider.tsx`; screens declare button order with `src/input/useFocusScope.ts` (`onMove` can take over Up/Down, as the volume slider does); on-screen test pad for Expo Go.
- Focus highlight is a yellow ring with a dark edge (`Focusable`). Down order follows the screen top to bottom.
- The native key bridge pauses while `textEditing` is true so controller keys don't steal focus from `TextInput`.
- Expo Go must not import `expo-key-event`; native modules are checked with `requireOptionalNativeModule` (`src/config/runtime.ts`), and only `isExpoGo()` there detects Expo Go. Plain `expo start` opens a dev-client URL that Expo Go cannot use.
- Bike buttons (Honda H'ness, `HONDA BTU`, custom BLE GATT, not a keyboard): `modules/wheely-bike-buttons` (EAS builds only) subscribes to characteristic `6C060578-D1D9-460A-B86F-EB97F01B2227` in service `8536E103-6771-4D4B-9702-287CB5E1340F` and writes nothing else; `src/input/BikeBridge.tsx` + `bikeButtons.ts` map Up `01`, Down `02`, Right `04`=Enter, Left `03`=Back. Confirmed with nRF Connect: Down hold `07` mute, Left hold `08` menu, Right hold `0A` bike mode (buttons stop reaching the phone), Left hold there `09` back; no value on Up hold.
  - The bike forgets the button setup at ignition-off. RoadSync must run once after ignition-on (then force-stop or uninstall it, or it narrates every press).
  - Stage 2 (not started): Wheely does pairing and registration itself. Protocol reference (PCX, unverified on H'ness): github.com/gdorgian/ScooterLink `docs/PROTOCOL.md`. Never write to the DFU or screen/colour commands.

## Screens
Routes: `/`, `/navigation`, `/more`, `/contacts`, `/settings`, `/controller`.

### Landing (`/`)
- No map or GPS. Six equal rows: `ShortcutCard` Where to? (1), `ShortcutCard` Call someone? (1), `MediaCard variant="full"` (4), then `Dock` (More). Order: `where-to`, `call`, `prev`, `play`, `next`, `more`.
- Home and Work are deliberately not here (rider's choice, to give music the room). `design/new main screen*` mockups predate this.

### Search (`DestinationOverlay`, used by `/navigation` and More's Update rows)
- Search field, voice row, then large cards (current location for origin, select on map, Home, Work), then results. The list scrolls with the highlight.
- An unset Home/Work card switches that search to save it (`onSetSaved`); Back returns to the normal search.
- Keyboard focus on open uses a blur/refocus cycle (Expo Go Android loses the first keystrokes otherwise); re-check its timing if initial typing regresses.
- Voice (keyed mode): `expo-speech-recognition` + `src/services/voiceSearch.ts` (`en-IN`), `modules/wheely-bluetooth-mic` forces headset SCO with phone-mic fallback; dev/preview builds only. On the final transcript focus returns to `dest-voice` (Enter re-speaks), Down walks results, Enter picks → preview with START focused.

### `/navigation`
- Launch params: `destination`, `destinationSubtitle`, `lat`, `lon`, `openSearch`, `saveAs`, `initialQuery`. A param-key effect resets state and aborts requests only when they change.
- Preview (`RoutePreview`): From/To, route, ETA, START/RESUME. Back/EXIT from active or arrived lands on the preview, then Back exits to `/` (shared `handleBack` for D-pad, `beforeRemove` and `BackHandler`). Cancelling a search or map pick with no destination chosen exits to `/`.
- **START rides from where the rider is.** A trip's origin comes from a fresh fix (`getFreshLocation`: under 5 s old, up to 6 s for 30 m accuracy), never the remembered `current` (`navigationStore.clear()` drops it). START fetches a new route (`startFromHere`) for a chosen origin, an ignored route, a route still loading, or when off the shown route (that last case rides the shown route if the fetch fails).
- Changing the end mid-ride routes from the current position.
- Ride: follow camera with tilt, turn banner (`turnIcon.ts`; flag past the last Google turn; `buildStepDistances` separates legs sharing a road), one-line bar (time • distance • speed) beside a red EXIT, pan/pinch pauses follow + RECENTER, Simulate Ride (12 m/s).
- Progress: `createRouteTracker` (`progress.ts`) matches near the last position (out-and-back legs) and jumps only after 3 agreeing moving fixes.
- Off route: >35 m (up to 60 with poor accuracy) or wrong way for 2 s; reroutes with the rider's heading (after 30 m of movement, spaced 8 s, 16 s, then 30 s). Settings → Auto reroute (default on) takes the new route at once; off shows FOLLOW (highlighted when it appears) / IGNORE (ends the ride on the paused preview).
- Arrival stays on screen (destination pin, last-mile gap) with I'VE ARRIVED / SEARCH AGAIN.

### More (`/more`)
- Opens over landing or a ride (the ride keeps running). Rows: Volume, Call someone? (only during a trip, `from=trip`), Update Home, Update Work, Settings.
- Volume (`VolumeRow`, `useMediaVolume`, phone's media stream), highlighted first: Up/Down move as usual until Enter, then Up louder, Down quieter; Back or Enter leaves; touch drag works.
- Update rows only change the saved place (search or `SavedPlaceMapPicker`); `savedPlaces.ts` replaces "Selected on map" with the looked-up name.

### Settings
- Theme, Units, Auto reroute, Music app, Song names (+ "Option greyed out?" until granted), Button sounds, Controller. Helmet Audio, Voice Wake Word and Visor Contrast were removed at the rider's request.

## Music and sounds
- `modules/wheely-media` + `src/services/media.ts`: play/pause/next/previous need no permission. Play resumes what Wheely paused; otherwise it starts the preferred app (asked on first Play by `MusicAppPicker`): media-button broadcast, then open it and retry, then `MEDIA_PLAY_FROM_SEARCH`, then return to Wheely (needs "Display over other apps"). Next/previous do nothing in silence. `MediaBridge` polls every second.
- Song, artist and cover come from the media session and need "Notification access" (`NowPlayingService`, reads no notifications). Without it the card says "Music".
- Card design (rider's): the cover fills the whole card, cropped, under a tint from its own colour, controls on top, like Android's media notification.
  - Landing: song and artist top left (title 28 pt, up to 3 lines then "…", artist 20 pt straight after), previous/play/next stacked down the right 52%.
  - Map screens (keep this layout): song and artist above three buttons, fixed `mediaCardHeight` (112 dp, shared with the call card).
  - Until music starts there is only a PLAY SONGS button. Expo Go only flips the icon.
- Button sounds: `assets/sounds/{move,select,back}.ogg` (rider's files, packed by the module's `build.gradle`), bike buttons and test pad only, navigation usage so music isn't paused; silent during calls and voice listening.

## Calls
- `/contacts` (from landing, or More during a trip): last contacted, up to 5 favourites A–Z, Add, Find a contact (`expo-contacts`), Edit favourites. "Set up bike calls" row asks for permissions (no startup prompts); without it, or in Expo Go, calls open the phone app via `tel:`.
- `modules/wheely-phone-calls` (`PHONE_STATE`, `ACTION_CALL`, `acceptRingingCall`, deprecated `endCall`, call log, contact name, returns to front) → `PhoneBridge` → `callStore` (real calls change only when the phone reports it; the test pad simulates). Music pauses for a call and resumes only if it was playing.
- Rider's rules: bike buttons only; not the default phone app; extra permissions are fine; one SIM with a default (otherwise Android's chooser needs a touch, accepted). Android 14+ (rider: Nothing Phone 2, Android 16), stay usable on e.g. OnePlus 7T (don't raise `minSdk`; hang up needs Android 9+).
- UI: landing = large card covering Call someone? + music; `/navigation` = `CallCard` in the music slot; elsewhere `AppShell`'s small card (screens with their own pass `hostsCall`). Green "Call accepted" / red "Call ended" wash. `CallHost` speaks "Call from <name>" (not heard on the phone; rider says don't chase it).
- Buttons (rider's rules, handled in `ControllerProvider`): Back never answers, declines or ends a call. Ringing highlights Answer once; after any screen change the screen's own button is highlighted (`releaseRinging()` in every `BackHandler`). Answered/outgoing calls highlight Hang up, which takes the music card's place in the order. Presses are ignored for 1 s after the card changes; a second incoming call is ignored. Outgoing calls can't tell when answered ("Outgoing call" + timer). Hang up is large for touch.

## Maps, search and routing
- Surfaces (`MapSurface`): Google (`GoogleMapView`) whenever the key is set, **including Expo Go** (what the rider tests); else MapLibre + OpenFreeMap (`MapLibreMap`, dev build) or `RealMap` (Expo Go, OSM raster via `tile.openstreetmap.de`; `tile.openstreetmap.org` blocks apps). Google keeps its default look; `customMapStyle` only hides road names (an unknown `featureType` rejects the whole style).
- Route width follows real zoom (`routeWidthForZoom` in `camera.ts`) with a dark border; road names show inside the line from `ROAD_NAME_MIN_ZOOM` (18) while riding.
- Camera: speed-adaptive zoom 20→15.5 (zooms out past 50 km/h, smoothed, frozen while panning), ~100 dp look-ahead. `useSmoothRider` moves arrow, camera and grey/blue cut every 120 ms between 1 Hz fixes. Arrow is a native bitmap (`riderPuckImage.ts`; MapLibre uses `RiderPuck.tsx`) with an accuracy halo, snapped to the heading-aware route projection.
- Location (`location.ts`): highest accuracy, 1 s, `distanceInterval: 0` (standstill must still report).
- Map pick (`mapPick.tsx`): tap a named place or long-press + confirm; preview commits immediately, naming happens in the background, the gap to the exact pin stays visible.
- Search: Google Places (New) first (50-call session cap, cache, 600 ms debounce, 3 chars, 8 s timeout, abort, 402/403/429 circuit breaker), Nominatim fallback.
- Routing (`routing.ts`): Google Routes API (`TWO_WHEELER`, `TRAFFIC_AWARE`, alternatives; 150-call cap, 2 min cache, 8 s timeout, circuit breaker), else OSRM car routes. Don't reintroduce the legacy Directions API (not enabled on the key). Keep `routeNotice()` wherever a route shows (two-wheeler beta warning or "Backup car route"). `chooseBestRide` prefers smoother roads within ~60 s / 5% of fastest. Pins snap via Roads `snapToRoads` (10-call cap, OSRM fallback). A Google timeout falls back to OSRM; only the caller's abort stops. The `/navigation` route fetch aborts only when the trip changes (no effect cleanup, so a late pin name can't strand loading).

## Layout and transitions
- `expo-router/js-stack` + `src/navigation/transitions.ts`: screens slide, More slides up/down; in-screen views use `SlideSwap`. Buttons are ignored mid-slide (calls excepted).
- The stack animates the covered screen with the *new* screen's interpolator, so `moreFromBottom` must never use `next`. Dim with a black layer, never opacity on a whole screen; `MapSurface` creates the map after the slide; search focuses after the slide; map screens pass `hasMap`. Judge smoothness with `npm run go:tunnel -- --no-dev --minify`. `AppShell` uses safe-area insets, not `SafeAreaView`.
- Map screens: edge-to-edge map behind the tiles (`MapBackdrop` fade), bottom buttons `controlHeight` (56 dp), `logoLift` keeps the Google logo visible, every map takes `coveredBottom` padding, wrappers above the map need `pointerEvents="box-none"`.
- Screen stays on whenever Wheely is in front (`modules/wheely-screen-on`; `useKeepAwake` for Expo Go).
- Design tokens: `design/DESIGN.md` and `src/theme/tokens.ts`.

## Before any public release (Play Store)
- Play installs should avoid the restricted-settings and Play Protect blocks (not verified; check with an internal testing release).
- `READ_CALL_LOG` is restricted by Play. Apply with the Permissions Declaration Form under "In-vehicle hands-free use and projected display" (reviewed, described as temporary). Policy: support.google.com/googleplay/android-developer/answer/10208820 (update effective 2027-01-27, answer/17225965, keeps that exception; re-check before applying). If refused, remove it: incoming calls lose number and name, and "last contacted" covers only calls made from Wheely.
- Notification access is a sensitive permission too; check Play's current rules before release.
- Replace the public Nominatim/OSRM endpoints with a keyed or self-hosted provider.

## Working notes
- Road-test screenshots: `example screenshots/` (gitignored, this Codespace only). "The latest screenshot" means the newest file there.
- Known, not fixed: route legs sharing the same road render as one line.
- `npx expo export --platform android` has not been re-run since the MapLibre integration.
