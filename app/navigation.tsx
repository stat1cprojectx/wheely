import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { AppsView } from '../src/components/AppsView';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { Dock } from '../src/components/Dock';
import { Focusable } from '../src/components/Focusable';
import { MapSurface } from '../src/components/MapSurface';
import { MediaCard } from '../src/components/MediaCard';
import { NavBanner } from '../src/components/NavBanner';
import { RoutePreview } from '../src/components/RoutePreview';
import { useFocusScope, type FocusApi } from '../src/input/useFocusScope';
import { adaptiveNavCamera } from '../src/services/camera';
import { getCurrentLocation, watchLocation, type LatLng } from '../src/services/location';
import {
  bearingBetween,
  distanceMeters,
  fetchRoute,
  formatDistance,
  formatDuration,
  formatEta,
  formatSpeed,
  identifyMapPlace,
  isAbortError,
  projectRoute,
  reverseGeocodePoint,
  type PlaceResult,
  type RoutePlan,
} from '../src/services/routing';
import { createRouteSampler, SIMULATION_SPEED_MPS } from '../src/services/simulation';
import { useAppStore } from '../src/store/appStore';
import { useNavigationStore } from '../src/store/navigationStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

type Phase = 'preview' | 'active' | 'complete';
type SearchKind = 'origin' | 'destination';

const PREVIEW_ORDER = ['change-origin', 'change-destination', 'start', 'play', 'ask-ai', 'more'];
const ACTIVE_ORDER = ['exit', 'voice', 'simulate', 'prev', 'play', 'next', 'ask-ai', 'more'];
const ACTIVE_UNFOLLOW_ORDER = ['recenter', 'exit', 'voice', 'simulate', 'prev', 'play', 'next', 'ask-ai', 'more'];
const ACTIVE_REROUTE_ORDER = ['reroute-follow', 'reroute-ignore', ...ACTIVE_ORDER];
const ACTIVE_UNFOLLOW_REROUTE_ORDER = ['reroute-follow', 'reroute-ignore', ...ACTIVE_UNFOLLOW_ORDER];
const COMPLETE_ORDER = ['ive-arrived', 'search-again', 'ask-ai', 'more'];
const PICK_ORDER = ['pick-confirm', 'pick-again', 'pick-cancel', 'pick-recenter', 'pick-north'];
const APPS_ORDER_PREVIEW = ['start', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];
const APPS_ORDER_ACTIVE = ['exit', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];
const APPS_ORDER_COMPLETE = ['ive-arrived', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];

const SIM_TICK_MS = 120;
const TURN_ADVANCE_METERS = 30;
const ARRIVAL_METERS = 15;
const DIRECT_ARRIVAL_METERS = 25;
const ROUTE_HEADING_MAX_DISTANCE = 25;
const OFF_ROUTE_DISTANCE = 70;
const BACK_ON_ROUTE_DISTANCE = 30;
const OFF_ROUTE_SUSTAIN_MS = 3000;
const ON_ROUTE_SUSTAIN_MS = 5000;
const REROUTE_MIN_INTERVAL_MS = 15000;
const REROUTE_MIN_MOVE_METERS = 30;
const IGNORE_COOLDOWN_MS = 45000;

function parseCoord(value: string | number | null | undefined) {
  if (value == null || value === '') return Number.NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export default function NavigationScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{
    destination?: string;
    destinationSubtitle?: string;
    lat?: string;
    lon?: string;
    openSearch?: string;
    saveAs?: string;
    initialQuery?: string;
  }>();
  const { colors } = useTheme();
  const units = useAppStore((s) => s.units);
  const setDestination = useAppStore((s) => s.setDestination);
  const destinationName = useAppStore((s) => s.destination);
  const destinationSubtitle = useAppStore((s) => s.destinationSubtitle);
  const savedDestinationLat = useAppStore((s) => s.destinationLatitude);
  const savedDestinationLon = useAppStore((s) => s.destinationLongitude);
  const homePlace = useAppStore((s) => s.homePlace);
  const saveHomePlace = useAppStore((s) => s.saveHomePlace);
  const saveWorkPlace = useAppStore((s) => s.saveWorkPlace);
  const clearDestination = useAppStore((s) => s.clearDestination);
  const current = useNavigationStore((s) => s.current);
  const setCurrent = useNavigationStore((s) => s.setCurrent);
  const route = useNavigationStore((s) => s.route);
  const setRoute = useNavigationStore((s) => s.setRoute);
  const loading = useNavigationStore((s) => s.loading);
  const setLoading = useNavigationStore((s) => s.setLoading);
  const error = useNavigationStore((s) => s.error);
  const setError = useNavigationStore((s) => s.setError);
  const follow = useNavigationStore((s) => s.follow);
  const setFollow = useNavigationStore((s) => s.setFollow);

  const [phase, setPhase] = useState<Phase>('preview');
  const [search, setSearch] = useState<SearchKind | null>(
    params.openSearch === 'destination' || params.openSearch === 'origin' ? params.openSearch : null,
  );
  const [saveAs, setSaveAs] = useState<'home' | 'work' | null>(
    params.saveAs === 'home' || params.saveAs === 'work' ? params.saveAs : null,
  );
  const [initialQuery, setInitialQuery] = useState(params.initialQuery ?? '');
  const [mapPickMode, setMapPickMode] = useState(false);
  const [northLocked, setNorthLocked] = useState(false);
  const [offRouteSuggested, setOffRouteSuggested] = useState<RoutePlan | null>(null);
  const [rerouteLoading, setRerouteLoading] = useState(false);
  const [rerouteDismissed, setRerouteDismissed] = useState(false);
  const [pendingPin, setPendingPin] = useState<LatLng | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [smoothedSpeed, setSmoothedSpeed] = useState<number | null>(null);
  const [mapRouteTarget, setMapRouteTarget] = useState<LatLng | null>(null);
  const [origin, setOrigin] = useState<{ coordinate: LatLng; name: string } | null>(null);
  // Latch the first known start so live GPS updates don't repeatedly refetch routes.
  const [routeOrigin, setRouteOrigin] = useState<LatLng | null>(null);
  const [selectedDestination, setSelectedDestination] = useState<PlaceResult | null>(null);
  // A search opened from landing with no chosen destination must exit straight
  // to home on cancel instead of falling through to an empty route preview.
  const [destinationChosen, setDestinationChosen] = useState(
    (Number.isFinite(parseCoord(params.lat)) && Number.isFinite(parseCoord(params.lon))) ||
      (params.openSearch !== 'destination' &&
        params.openSearch !== 'origin' &&
        savedDestinationLat != null &&
        savedDestinationLon != null),
  );
  const [finished, setFinished] = useState(false);
  const [resumeDistance, setResumeDistance] = useState<number | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [recenterToken, setRecenterToken] = useState(0);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [appsOpen, setAppsOpen] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const isPreview = phase === 'preview';
  const complete = phase === 'complete';
  const lastCoordRef = useRef<LatLng | null>(null);
  const simDistanceRef = useRef(0);
  const arrivalRef = useRef(false);
  // True only for intentional exits (I've arrived / explicit leave) so system
  // swipe/hardware back can be intercepted and converted into pause/preview.
  const allowSystemBackRef = useRef(false);
  const phaseRef = useRef(phase);
  const appsOpenRef = useRef(appsOpen);
  const searchRef = useRef(search);
  const mapPickModeRef = useRef(mapPickMode);
  const previousZoomRef = useRef<number | undefined>(undefined);
  const lastProjectionSegmentRef = useRef<number | null>(null);
  const focusRef = useRef<FocusApi | null>(null);
  const lastLongPressAtRef = useRef(0);
  const tapAbortRef = useRef<AbortController | null>(null);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const lastTapRef = useRef<{ at: number; coordinate: LatLng; named: boolean } | null>(null);
  const offRouteSinceRef = useRef<number | null>(null);
  const onRouteSinceRef = useRef<number | null>(null);
  const lastRerouteAtRef = useRef(0);
  const rerouteOriginRef = useRef<LatLng | null>(null);
  const rerouteAbortRef = useRef<AbortController | null>(null);
  const snoozeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  phaseRef.current = phase;
  appsOpenRef.current = appsOpen;
  searchRef.current = search;
  mapPickModeRef.current = mapPickMode;

  const destinationPlace = useMemo<PlaceResult | null>(() => {
    const lat = selectedDestination?.coordinate.latitude ?? parseCoord(params.lat ?? savedDestinationLat);
    const lon = selectedDestination?.coordinate.longitude ?? parseCoord(params.lon ?? savedDestinationLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const explicit = Number.isFinite(parseCoord(params.lat)) && Number.isFinite(parseCoord(params.lon));
    return {
      id: selectedDestination?.id ?? 'destination',
      name: selectedDestination?.name ?? (explicit ? params.destination : destinationName) ?? params.destination ?? 'Destination',
      subtitle: selectedDestination?.subtitle ?? (explicit ? params.destinationSubtitle : destinationSubtitle) ?? 'Selected destination',
      coordinate: { latitude: lat, longitude: lon },
    };
  }, [destinationName, destinationSubtitle, params.destination, params.destinationSubtitle, params.lat, params.lon, savedDestinationLat, savedDestinationLon, selectedDestination]);
  const destination = destinationPlace?.name ?? 'Destination';
  // Free-form map pins route to the nearest drivable road; searched places route
  // directly to their own coordinate.
  const routeDestination = destinationPlace
    ? mapRouteTarget ?? destinationPlace.coordinate
    : null;

  const clearOffRoute = useCallback(() => {
    rerouteAbortRef.current?.abort();
    rerouteAbortRef.current = null;
    clearTimeout(snoozeTimerRef.current ?? undefined);
    snoozeTimerRef.current = null;
    offRouteSinceRef.current = null;
    onRouteSinceRef.current = null;
    rerouteOriginRef.current = null;
    setOffRouteSuggested(null);
    setRerouteLoading(false);
    setRerouteDismissed(false);
  }, []);

  const stopNavigation = useCallback(() => {
    allowSystemBackRef.current = true;
    clearOffRoute();
    setSimulating(false);
    clearDestination();
    setSelectedDestination(null);
    setOrigin(null);
    setFinished(false);
    useNavigationStore.getState().clear();
    router.back();
  }, [clearDestination, clearOffRoute, router]);

  const closeSearch = useCallback(() => {
    setSearch(null);
    setSaveAs(null);
    setInitialQuery('');
    if (!destinationChosen && phaseRef.current === 'preview') {
      stopNavigation();
    }
  }, [destinationChosen, stopNavigation]);

  useEffect(() => () => {
    rerouteAbortRef.current?.abort();
    tapAbortRef.current?.abort();
    reverseAbortRef.current?.abort();
    clearTimeout(snoozeTimerRef.current ?? undefined);
  }, []);

  const applyLocation = useCallback(
    (coord: LatLng) => {
      const previous = lastCoordRef.current;
      // Android often reports heading 0 until speed builds; prefer movement
      // bearing in that case so the live blue arrow tracks the real direction.
      const gpsHeading = coord.heading != null && coord.heading > 0 ? coord.heading : null;
      const heading = gpsHeading ?? (previous ? bearingBetween(previous, coord) : coord.heading ?? 0);
      const next = { ...coord, heading };
      lastCoordRef.current = next;
      setCurrent(next);
    },
    [setCurrent],
  );

  // Live GPS is ignored while Simulate Ride drives the puck, while a custom
  // start is being explored, and after arrival so the finished pins stay put.
  useEffect(() => {
    if (simulating || origin || resumeDistance !== null || phase === 'complete') return;
    getCurrentLocation()
      .then(applyLocation)
      .catch((e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
    const stop = watchLocation(applyLocation, (e) =>
      setError(e instanceof Error ? e.message : 'Location unavailable'),
    );
    return stop;
  }, [applyLocation, origin, phase, resumeDistance, setError, simulating]);

  useEffect(() => {
    if (origin || routeOrigin || !current) return;
    setRouteOrigin(current);
  }, [current, origin, routeOrigin]);

  const desiredOrigin = origin?.coordinate ?? routeOrigin;
  const routedFor = useRef<string | null>(null);
  // Expo Router can reuse a mounted /navigation route when pushed with new
  // params; reset its state only when the incoming launch params actually change.
  const paramKey = [
    params.openSearch ?? '',
    params.saveAs ?? '',
    params.initialQuery ?? '',
    params.destination ?? '',
    params.destinationSubtitle ?? '',
    params.lat ?? '',
    params.lon ?? '',
  ].join('|');
  const appliedParamKeyRef = useRef(paramKey);
  useEffect(() => {
    if (appliedParamKeyRef.current === paramKey) return;
    appliedParamKeyRef.current = paramKey;
    clearOffRoute();
    reverseAbortRef.current?.abort();
    reverseAbortRef.current = null;
    useNavigationStore.getState().clear();
    lastCoordRef.current = null;
    arrivalRef.current = false;
    setPhase('preview');
    setSearch(params.openSearch === 'destination' || params.openSearch === 'origin' ? params.openSearch : null);
    setSaveAs(params.saveAs === 'home' || params.saveAs === 'work' ? params.saveAs : null);
    setInitialQuery(params.initialQuery ?? '');
    setSelectedDestination(null);
    setDestinationChosen(
      (Number.isFinite(parseCoord(params.lat)) && Number.isFinite(parseCoord(params.lon))) ||
        (params.openSearch !== 'destination' &&
          params.openSearch !== 'origin' &&
          useAppStore.getState().destinationLatitude != null &&
          useAppStore.getState().destinationLongitude != null),
    );
    setMapRouteTarget(null);
    setOrigin(null);
    setRouteOrigin(null);
    setFinished(false);
    setResumeDistance(null);
    routedFor.current = null;
  }, [clearOffRoute, paramKey, params.destination, params.destinationSubtitle, params.initialQuery, params.lat, params.lon, params.openSearch, params.saveAs]);
  useEffect(() => {
    if (!desiredOrigin || !destinationPlace || !routeDestination || arrivalRef.current) return;
    const key = `${desiredOrigin.latitude.toFixed(5)},${desiredOrigin.longitude.toFixed(5)}->${routeDestination.latitude.toFixed(6)},${routeDestination.longitude.toFixed(6)}`;
    if (routedFor.current === key) return;
    routedFor.current = key;
    setLoading(true);
    const controller = new AbortController();
    fetchRoute(desiredOrigin, { ...destinationPlace, coordinate: routeDestination }, controller.signal)
      .then((plan) => {
        if (controller.signal.aborted) return;
        setRoute(plan);
        setLoading(false);
      })
      .catch((e) => {
        if (controller.signal.aborted || isAbortError(e)) return;
        routedFor.current = null;
        setError(e instanceof Error ? e.message : 'Route failed');
      });
    return () => controller.abort();
  }, [desiredOrigin, destinationPlace, routeDestination, setError, setLoading, setRoute]);

  useEffect(() => {
    setActiveStepIndex(route && route.steps.length > 1 ? 1 : 0);
    simDistanceRef.current = 0;
    arrivalRef.current = false;
    setResumeDistance(null);
  }, [route]);

  const sampler = useMemo(() => (route ? createRouteSampler(route.coordinates) : null), [route]);

  useEffect(() => {
    if (!simulating || !sampler || phase !== 'active') return;
    const timer = setInterval(() => {
      const nextDistance = simDistanceRef.current + SIMULATION_SPEED_MPS * (SIM_TICK_MS / 1000);
      const sample = sampler.sample(nextDistance);
      simDistanceRef.current = nextDistance;
      applyLocation(sample);
    }, SIM_TICK_MS);
    return () => clearInterval(timer);
  }, [applyLocation, phase, sampler, simulating]);

  const projection = useMemo(
    () =>
      route && current
        ? projectRoute(current, route.coordinates, {
            heading: current.heading,
            speed: current.speed,
            previousSegment: lastProjectionSegmentRef.current,
          })
        : null,
    [current, route],
  );
  useEffect(() => {
    lastProjectionSegmentRef.current = projection?.segmentIndex ?? null;
  }, [projection]);

  // Derive the upcoming maneuver from cumulative step distances along the
  // mapped route rather than a fixed proximity radius to a raw GPS point.
  useEffect(() => {
    if (!route || !projection || route.stepDistances.length === 0) return;
    const passed = projection.distanceFromStart - TURN_ADVANCE_METERS;
    let index = Math.min(1, route.steps.length - 1);
    for (let i = 1; i < route.stepDistances.length; i += 1) {
      if (route.stepDistances[i] <= passed) {
        index = Math.min(i + 1, route.steps.length - 1);
      } else {
        break;
      }
    }
    setActiveStepIndex(index);
  }, [projection, route]);

  // Continuously watch for off-route riding and suggest a fresh ride-quality
  // route from the rider's real position. Ignoring a suggestion silences the
  // prompt briefly but never stops monitoring or reaching the destination.
  const offRouteDistance = projection?.distanceToRoute ?? 0;
  useEffect(() => {
    if (phase !== 'active' || simulating || !current || !destinationPlace || !routeDestination) return;
    const now = Date.now();

    if (offRouteDistance > OFF_ROUTE_DISTANCE) {
      onRouteSinceRef.current = null;
      if (offRouteSinceRef.current == null) offRouteSinceRef.current = now;
    } else if (offRouteDistance <= BACK_ON_ROUTE_DISTANCE) {
      offRouteSinceRef.current = null;
      if (onRouteSinceRef.current == null) onRouteSinceRef.current = now;
      if (now - onRouteSinceRef.current >= ON_ROUTE_SUSTAIN_MS) {
        onRouteSinceRef.current = null;
        rerouteOriginRef.current = null;
        setOffRouteSuggested(null);
        setRerouteLoading(false);
      }
    } else {
      onRouteSinceRef.current = null;
    }

    const sustained =
      offRouteSinceRef.current != null && now - offRouteSinceRef.current >= OFF_ROUTE_SUSTAIN_MS;
    if (!sustained) return;
    const movedEnough =
      !rerouteOriginRef.current ||
      distanceMeters(rerouteOriginRef.current, current) >= REROUTE_MIN_MOVE_METERS;
    if (!movedEnough || now - lastRerouteAtRef.current < REROUTE_MIN_INTERVAL_MS) return;

    lastRerouteAtRef.current = now;
    rerouteOriginRef.current = current;
    rerouteAbortRef.current?.abort();
    const controller = new AbortController();
    rerouteAbortRef.current = controller;
    setRerouteLoading(true);
    fetchRoute(current, { ...destinationPlace, coordinate: routeDestination }, controller.signal)
      .then((plan) => {
        if (controller.signal.aborted || phaseRef.current !== 'active') return;
        setOffRouteSuggested(plan);
      })
      .catch((error) => {
        if (!isAbortError(error)) setRerouteLoading(false);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRerouteLoading(false);
      });
  }, [
    current,
    destinationPlace,
    offRouteDistance,
    phase,
    routeDestination,
    simulating,
  ]);

  // The rider marker sits on the road-snapped route point. Once finished it
  // stays at the route end so the gap to the destination pin stays visible.
  const riderPoint = finished
    ? (route?.coordinates[route.coordinates.length - 1] ?? current)
    : (projection?.point ?? current);
  const destinationGap =
    riderPoint && destinationPlace
      ? distanceMeters(riderPoint, destinationPlace.coordinate)
      : 0;

  const nextStep = route?.steps[Math.min(activeStepIndex, route.steps.length - 1)] ?? null;
  const distanceToTurn = nextStep && current ? distanceMeters(current, nextStep.location) : 0;

  const activeDistance = projection?.remainingMeters ?? route?.distanceMeters ?? 0;
  const activeDuration = route
    ? route.durationSeconds * (projection ? 1 - projection.ratio : 1)
    : 0;
  const coveredDistance = projection?.distanceFromStart ?? 0;
  const speed = formatSpeed(current?.speed, units);

  // Snap to the OSRM road tangent whenever the rider is on the route; GPS
  // course is only a fallback for off-route movement.
  const gpsHeading =
    current?.heading != null && current.heading >= 0 && (current.speed ?? 0) > 1 ? current.heading : null;
  const routeHeading =
    projection && projection.distanceToRoute <= ROUTE_HEADING_MAX_DISTANCE && activeDistance > 0
      ? projection.bearing
      : null;
  const riderHeading = routeHeading ?? gpsHeading ?? projection?.bearing ?? current?.heading ?? 0;
  // Snap the puck onto the routed road whenever GPS is close to the path. On
  // stacked flyovers raw GPS can jump to the road above/below; the heading-aware
  // projection keeps the arrow on the road being ridden.
  const onRoute =
    !!projection && projection.distanceToRoute <= ROUTE_HEADING_MAX_DISTANCE && activeDistance > 0;
  const mapRider = simulating || finished
    ? riderPoint
    : onRoute && projection
      ? { ...projection.point, accuracy: current?.accuracy }
      : (current ?? riderPoint);
  const mapHeading = onRoute ? riderHeading : (gpsHeading ?? riderHeading);

  // EMA over ~1 s GPS ticks keeps speed-based zoom smooth; transition only on
  // half-zoom steps via adaptiveNavCamera hysteresis.
  useEffect(() => {
    const target = simulating ? SIMULATION_SPEED_MPS : (current?.speed ?? 0);
    setSmoothedSpeed((prev) => (prev == null ? target : prev * 0.7 + target * 0.3));
  }, [current, simulating]);
  const navCamera = useMemo(() => {
    const next = adaptiveNavCamera(smoothedSpeed ?? 0, previousZoomRef.current);
    previousZoomRef.current = next.zoom;
    return next;
  }, [smoothedSpeed]);

  const openSearch = useCallback((kind: SearchKind) => {
    setAppsOpen(false);
    setShowAi(false);
    setSaveAs(null);
    setInitialQuery('');
    setSearch(kind);
  }, []);

  const handlePickDestination = useCallback(
    (place: PlaceResult) => {
      // Changing the end during/after a ride starts the new route from where
      // the rider actually is; the old traveled history is discarded.
      if (projection && projection.distanceFromStart > ARRIVAL_METERS && riderPoint) {
        setOrigin({ coordinate: riderPoint, name: 'Current location' });
      }
      reverseAbortRef.current?.abort();
      reverseAbortRef.current = null;
      arrivalRef.current = false;
      clearOffRoute();
      setFinished(false);
      setResumeDistance(null);
      setSelectedDestination(place);
      setDestinationChosen(true);
      setMapRouteTarget(place.routeCoordinate ?? null);
      setDestination(place.name, place.subtitle, place.coordinate);
      if (saveAs === 'home') {
        saveHomePlace({ id: place.id, label: 'Home', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
      } else if (saveAs === 'work') {
        saveWorkPlace({ id: place.id, label: 'Work', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
      }
      setSaveAs(null);
      setInitialQuery('');
      setSearch(null);
      setMapPickMode(false);
      setPendingPin(null);
      setPhase('preview');
      setFollow(false);
      setSimulating(false);
      setError(null);
    },
    [clearOffRoute, projection, riderPoint, saveAs, saveHomePlace, saveWorkPlace, setDestination, setError, setFollow],
  );

  const openMapPick = useCallback(() => {
    tapAbortRef.current?.abort();
    lastTapRef.current = null;
    setSearch(null);
    setAppsOpen(false);
    setShowAi(false);
    setPendingPin(null);
    setPickError(null);
    setNorthLocked(false);
    setFollow(true);
    setRecenterToken((token) => token + 1);
    setMapPickMode(true);
  }, [setFollow]);

  const cancelMapPick = useCallback(() => {
    tapAbortRef.current?.abort();
    lastTapRef.current = null;
    setMapPickMode(false);
    setPendingPin(null);
    setPickError(null);
    setNorthLocked(false);
    setFollow(false);
    if (destinationChosen) {
      setSearch('destination');
    } else {
      stopNavigation();
    }
  }, [destinationChosen, setFollow, stopNavigation]);

  // Commit the preview immediately; OSRM /route snaps the endpoint to the
  // nearest drivable road on its own, so no blocking /nearest call is needed.
  const confirmMapPin = useCallback(() => {
    if (!pendingPin) return;
    const coord = pendingPin;
    const id = `map-pin-${Date.now()}`;
    handlePickDestination({
      id,
      name: 'Selected on map',
      subtitle: `${coord.latitude.toFixed(5)}, ${coord.longitude.toFixed(5)}`,
      coordinate: coord,
    });
    const controller = new AbortController();
    reverseAbortRef.current = controller;
    reverseGeocodePoint(coord, controller.signal)
      .then((reverse) => {
        if (controller.signal.aborted || !reverse) return;
        setSelectedDestination((place) =>
          place?.id === id ? { ...place, name: reverse.name, subtitle: reverse.subtitle } : place,
        );
        if (useAppStore.getState().destination === 'Selected on map') {
          setDestination(reverse.name, reverse.subtitle, coord);
        }
      })
      .catch(() => undefined);
  }, [handlePickDestination, pendingPin, setDestination]);

  const goToIdentifiedPlace = useCallback(
    (coord: LatLng, name: string, subtitle: string) => {
      handlePickDestination({ id: 'map-place', name, subtitle, coordinate: coord });
    },
    [handlePickDestination],
  );

  // Short tap: native POI or reverse-geocoded named place charts a route right
  // away; unnamed points still require the long-press pin confirmation.
  const handleMapTap = async (coord: LatLng, poiName?: string) => {
    if (!mapPickModeRef.current || Date.now() - lastLongPressAtRef.current < 700) return;
    const now = Date.now();
    const previous = lastTapRef.current;
    if (previous && now - previous.at < 400 && distanceMeters(previous.coordinate, coord) < 20) {
      if (previous.named || !poiName) return;
      tapAbortRef.current?.abort();
    }
    lastTapRef.current = { at: now, coordinate: coord, named: !!poiName };
    if (poiName) {
      goToIdentifiedPlace(coord, poiName, 'Selected on map');
      return;
    }
    tapAbortRef.current?.abort();
    const controller = new AbortController();
    tapAbortRef.current = controller;
    try {
      const identified = await identifyMapPlace(coord, controller.signal);
      if (controller.signal.aborted || !mapPickModeRef.current) return;
      if (identified) {
        goToIdentifiedPlace(coord, identified.name, identified.subtitle);
        return;
      }
      setPendingPin(coord);
      setPickError(null);
      focus.focus('pick-confirm');
    } catch (error) {
      if (isAbortError(error) || !mapPickModeRef.current) return;
      setPendingPin(coord);
      setPickError(null);
      focus.focus('pick-confirm');
    }
  };

  const acceptReroute = useCallback(() => {
    if (!offRouteSuggested) return;
    clearOffRoute();
    setRoute(offRouteSuggested);
    setFollow(true);
    lastRerouteAtRef.current = Date.now();
    rerouteOriginRef.current = current;
  }, [clearOffRoute, current, offRouteSuggested, setFollow, setRoute]);

  const ignoreReroute = useCallback(() => {
    setRerouteDismissed(true);
    clearTimeout(snoozeTimerRef.current ?? undefined);
    snoozeTimerRef.current = setTimeout(() => setRerouteDismissed(false), IGNORE_COOLDOWN_MS);
  }, []);

  const handlePickOrigin = useCallback(
    (place: PlaceResult) => {
      setOrigin({ coordinate: place.coordinate, name: place.name });
      applyLocation(place.coordinate);
      setResumeDistance(null);
      setSimulating(false);
      setFinished(false);
      arrivalRef.current = false;
      setSearch(null);
      setPhase('preview');
      setFollow(false);
      setError(null);
    },
    [applyLocation, setError, setFollow],
  );

  const handlePickCurrentLocation = useCallback(() => {
    setOrigin(null);
    setRouteOrigin(null);
    setResumeDistance(null);
    setSimulating(false);
    setSearch(null);
    setFinished(false);
    arrivalRef.current = false;
    setPhase('preview');
    setFollow(false);
    getCurrentLocation()
      .then((coord) => {
        applyLocation(coord);
        setRouteOrigin(coord);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
  }, [applyLocation, setError, setFollow]);

  const startNavigation = useCallback(() => {
    if (finished) {
      openSearch('destination');
      return;
    }
    arrivalRef.current = false;
    clearOffRoute();
    simDistanceRef.current = resumeDistance ?? 0;
    setResumeDistance(null);
    setPhase('active');
    setFollow(true);
    setActiveStepIndex(route && route.steps.length > 1 ? 1 : 0);
  }, [clearOffRoute, finished, openSearch, resumeDistance, route, setFollow]);

  // Back/EXIT during a ride pauses on the From/To preview, keeping the gray/blue
  // progress split so START resumes the remaining route.
  const pauseNavigation = useCallback(() => {
    clearOffRoute();
    setSimulating(false);
    setResumeDistance(projection?.distanceFromStart ?? simDistanceRef.current);
    setPhase('preview');
    setFollow(false);
  }, [clearOffRoute, projection, setFollow]);

  // Shared handler for D-pad Back and system back (gesture/hardware).
  const handleBack = useCallback(() => {
    if (mapPickModeRef.current) {
      cancelMapPick();
      return true;
    }
    if (appsOpenRef.current) {
      setAppsOpen(false);
      return true;
    }
    if (searchRef.current) {
      closeSearch();
      return true;
    }
    // Arrived -> completed From/To preview. Active -> paused preview.
    if (phaseRef.current === 'complete') {
      setPhase('preview');
      setFollow(false);
      return true;
    }
    if (phaseRef.current === 'active') {
      pauseNavigation();
      return true;
    }
    // Preview: allow the route to leave.
    return false;
  }, [cancelMapPick, closeSearch, pauseNavigation, setFollow]);

  // Phone swipe-back / Android hardware back bypass the focus-scope handler.
  // Intercept removal and treat it like a normal Back action.
  useEffect(() => {
    const nav = navigation as unknown as {
      addListener: (
        event: 'beforeRemove',
        cb: (e: { preventDefault: () => void; data?: { action?: { type?: string } } }) => void,
      ) => () => void;
    };
    const unsubscribe = nav.addListener('beforeRemove', (event) => {
      if (allowSystemBackRef.current) return;
      const action = event.data?.action;
      // Let programmatic replace/reset flows through; only guard back-like removal.
      if (action?.type && action.type !== 'GO_BACK' && action.type !== 'POP') return;
      if (handleBack()) {
        event.preventDefault();
        return;
      }
      allowSystemBackRef.current = true;
    });
    return unsubscribe;
  }, [handleBack, navigation]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (handleBack()) return true;
      stopNavigation();
      return true;
    });
    return () => sub.remove();
  }, [handleBack, stopNavigation]);

  // Simulated or live arrival stays on screen: the finished view shows the
  // destination pin, the road position, and the two follow-up actions. A direct
  // distance check also catches riders who ignored reroutes and reached the
  // destination via their own way.
  useEffect(() => {
    if (phase !== 'active' || arrivalRef.current) return;
    const directArrival =
      !!current &&
      !!destinationPlace &&
      (distanceMeters(current, destinationPlace.coordinate) <= DIRECT_ARRIVAL_METERS ||
        (!!routeDestination && distanceMeters(current, routeDestination) <= DIRECT_ARRIVAL_METERS));
    const routeArrival = !!projection && projection.remainingMeters <= ARRIVAL_METERS;
    if (!routeArrival && !directArrival) return;
    arrivalRef.current = true;
    clearOffRoute();
    setSimulating(false);
    setFinished(true);
    setResumeDistance(null);
    setPhase('complete');
    setFollow(false);
    const arrivedPoint = directArrival && current ? current : (projection?.point ?? current);
    if (arrivedPoint) {
      applyLocation({ ...arrivedPoint, speed: 0, heading: arrivedPoint.heading ?? projection?.bearing ?? 0 });
    }
  }, [applyLocation, clearOffRoute, current, destinationPlace, phase, projection, routeDestination, setFollow]);

  const recenter = useCallback(() => {
    setRecenterToken((token) => token + 1);
    if (simulating && sampler) {
      applyLocation(sampler.sample(simDistanceRef.current));
    } else if (origin) {
      applyLocation(origin.coordinate);
    } else {
      getCurrentLocation()
        .then(applyLocation)
        .catch((e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
    }
    setFollow(true);
  }, [applyLocation, origin, sampler, setError, setFollow, simulating]);

  const recenterPick = useCallback(() => {
    setNorthLocked(false);
    setRecenterToken((token) => token + 1);
    setFollow(true);
    getCurrentLocation()
      .then(applyLocation)
      .catch((e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
  }, [applyLocation, setError, setFollow]);

  const lockNorthPick = useCallback(() => {
    setNorthLocked(true);
    setFollow(true);
    setRecenterToken((token) => token + 1);
  }, [setFollow]);

  const pickOrder = pendingPin ? PICK_ORDER : ['pick-cancel', 'pick-recenter', 'pick-north'];
  const showRerouteCard =
    phase === 'active' && !simulating && !rerouteDismissed && (!!offRouteSuggested || rerouteLoading);
  const showRerouteActions =
    phase === 'active' && !simulating && !!offRouteSuggested && !rerouteDismissed;
  const order = mapPickMode
    ? pickOrder
    : appsOpen
      ? (phase === 'active' ? APPS_ORDER_ACTIVE : complete ? APPS_ORDER_COMPLETE : APPS_ORDER_PREVIEW)
      : isPreview
        ? PREVIEW_ORDER
        : complete
          ? COMPLETE_ORDER
          : showRerouteActions
            ? (follow ? ACTIVE_REROUTE_ORDER : ACTIVE_UNFOLLOW_REROUTE_ORDER)
            : follow
              ? ACTIVE_ORDER
              : ACTIVE_UNFOLLOW_ORDER;

  const focus = useFocusScope({
    id: 'navigation',
    priority: 0,
    order,
    initial: mapPickMode
      ? (pendingPin ? 'pick-confirm' : 'pick-cancel')
      : appsOpen
        ? (phase === 'active' ? 'exit' : complete ? 'ive-arrived' : 'start')
        : isPreview
          ? 'start'
          : complete
            ? 'ive-arrived'
            : showRerouteActions
              ? 'reroute-follow'
              : follow
                ? 'exit'
                : 'recenter',
    onEnter: (id) => {
      switch (id) {
        case 'reroute-follow': acceptReroute(); return;
        case 'reroute-ignore': ignoreReroute(); return;
        case 'pick-confirm': void confirmMapPin(); return;
        case 'pick-again': setPendingPin(null); setPickError(null); return;
        case 'pick-cancel': cancelMapPick(); return;
        case 'pick-recenter': recenterPick(); return;
        case 'pick-north': lockNorthPick(); return;
        case 'start':
          startNavigation();
          return;
        case 'change-origin':
          openSearch('origin');
          return;
        case 'change-destination':
          openSearch('destination');
          return;
        case 'ive-arrived':
          stopNavigation();
          return;
        case 'search-again':
          openSearch('destination');
          return;
        case 'exit':
          pauseNavigation();
          return;
        case 'recenter':
          recenter();
          return;
        case 'voice':
          setVoiceOn((v) => !v);
          return;
        case 'simulate':
          setSimulating((v) => !v);
          return;
        case 'play':
          setPlaying((v) => !v);
          return;
        case 'prev':
        case 'next':
          return;
        case 'ask-ai':
          setShowAi((v) => !v);
          return;
        case 'more':
          setAppsOpen((v) => !v);
          return;
        case 'apps-home':
          router.push('/');
          return;
        case 'apps-alex':
          setShowAi(true);
          return;
        case 'apps-coffee':
          router.push('/');
          return;
        case 'apps-podcasts':
          setPlaying((v) => !v);
          return;
        case 'apps-settings':
          router.push('/settings');
          return;
      }
    },
    onBack: () => {
      if (handleBack()) return true;
      stopNavigation();
      return true;
    },
  });
  focusRef.current = focus;

  // Start is the soft-selected default whenever the From/To preview is shown.
  // Running after commit avoids the outgoing search scope resetting focus.
  useEffect(() => {
    if (phase === 'preview' && !search && !mapPickMode) focusRef.current?.focus('start');
  }, [mapPickMode, phase, search]);

  const roundControl = (
    id: string,
    icon: keyof typeof MaterialIcons.glyphMap,
    color: string,
    onPress: () => void,
    label: string,
    active?: boolean,
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={label}
      radius={radius.full}
      style={{
        width: 52,
        height: 52,
        borderRadius: radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? colors.secondaryContainer : colors.surfaceContainerLow,
        borderColor: active ? colors.secondary : colors.outlineVariant,
      }}
    >
      <MaterialIcons name={icon} size={24} color={color} />
    </Focusable>
  );

  const controlBottom = follow ? 150 : 180;
  const recenterBottom = 84;
  const mapMode = phase === 'active' ? 'active' : complete ? 'complete' : isPreview ? 'preview' : 'idle';
  const mapTraveled = finished ? (route?.coordinates ?? []) : (projection?.traveled ?? []);
  const mapRemaining = finished ? [] : (projection?.remaining ?? []);
  const previewDuration = finished ? (route?.durationSeconds ?? 0) : activeDuration;
  const previewDistance = finished ? (route?.distanceMeters ?? 0) : activeDistance;
  const routeEnd = route?.coordinates[route.coordinates.length - 1] ?? null;
  const lastMileGap =
    routeEnd && destinationPlace ? distanceMeters(routeEnd, destinationPlace.coordinate) : 0;

  return (
    <AppShell
      footer={search ? null : <Dock focus={focus} onAskAi={() => setShowAi((v) => !v)} onMore={() => setAppsOpen((v) => !v)} moreActive={appsOpen} />}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'column', gap: spacing.sm }}>

        <View
          style={{
            flex: 1,
            minHeight: 280,
            borderRadius: radius.xl,
            overflow: 'hidden',
            backgroundColor: colors.surfaceContainerLowest,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
          }}
        >
          <MapSurface
            mode={mapPickMode ? 'idle' : mapMode}
            current={mapPickMode ? (current ?? riderPoint) : mapRider}
            destination={mapPickMode ? null : (destinationPlace?.coordinate ?? null)}
            pendingPin={mapPickMode ? pendingPin : null}
            route={mapPickMode ? [] : route?.coordinates ?? []}
            traveledRoute={mapPickMode ? [] : mapTraveled}
            remainingRoute={mapPickMode ? [] : mapRemaining}
            follow={follow && (mapPickMode || phase === 'active')}
            heading={mapPickMode ? 0 : mapHeading}
            cameraDuration={simulating ? 220 : 900}
            recenterToken={recenterToken}
            zoom={navCamera.zoom}
            lookAheadMeters={navCamera.lookAheadMeters}
            arrivedPin={complete}
            allowRotation={mapPickMode}
            northLocked={mapPickMode && northLocked}
            snapped={onRoute}
            onMapTap={mapPickMode ? handleMapTap : undefined}
            onLongPress={
              mapPickMode
                ? (coord) => {
                    lastLongPressAtRef.current = Date.now();
                    tapAbortRef.current?.abort();
                    lastTapRef.current = null;
                    setPendingPin(coord);
                    setPickError(null);
                    focus.focus('pick-confirm');
                  }
                : undefined
            }
            onUserGesture={() => {
              if (phase === 'active' || mapPickMode) setFollow(false);
            }}
            onRotationGesture={
              mapPickMode && northLocked
                ? () => {
                    setNorthLocked(false);
                    setFollow(false);
                  }
                : undefined
            }
          />

          {mapPickMode ? (
            <View
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 20,
                justifyContent: 'space-between',
                padding: spacing.sm,
                pointerEvents: 'box-none',
              }}
            >
              <View
                style={{
                  backgroundColor: colors.surfaceContainerLow,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: colors.outlineVariant,
                  padding: spacing.sm,
                }}
              >
                <Text style={[type.labelLg, { color: colors.onSurface }]}>
                  {pendingPin ? 'Destination pin selected' : 'Select destination on map'}
                </Text>
                <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                  {pendingPin
                    ? `${pendingPin.latitude.toFixed(5)}, ${pendingPin.longitude.toFixed(5)} — confirm or long press again`
                    : 'Tap a named place, or long press anywhere to drop a pin'}
                </Text>
              </View>

              <View style={{ gap: spacing.xs }}>
                {!!pickError && <Text style={[type.bodySm, { color: colors.error }]}>{pickError}</Text>}
                <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                  {pendingPin && (
                    <Focusable
                      id="pick-confirm"
                      focus={focus}
                      onPress={confirmMapPin}
                      accessibilityLabel="Use this destination"
                      radius={radius.md}
                      style={{
                        flex: 2,
                        minHeight: 48,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: spacing.xs,
                        backgroundColor: colors.primaryContainer,
                        borderColor: colors.primary,
                      }}
                    >
                      <Text style={[type.labelLg, { color: colors.onPrimaryContainer }]}>
                        USE THIS DESTINATION
                      </Text>
                    </Focusable>
                  )}
                  {pendingPin && (
                    <Focusable
                      id="pick-again"
                      focus={focus}
                      onPress={() => { setPendingPin(null); setPickError(null); }}
                      accessibilityLabel="Pick another point"
                      radius={radius.md}
                      style={{
                        flex: 1,
                        minHeight: 48,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: colors.surfaceContainerLow,
                        borderColor: colors.outlineVariant,
                      }}
                    >
                      <Text style={[type.labelSm, { color: colors.onSurface }]}>PICK AGAIN</Text>
                    </Focusable>
                  )}
                  <Focusable
                    id="pick-cancel"
                    focus={focus}
                    onPress={cancelMapPick}
                    accessibilityLabel="Cancel map destination"
                    radius={radius.md}
                    style={{
                      flex: 1,
                      minHeight: 48,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: colors.surfaceContainerLow,
                      borderColor: colors.outlineVariant,
                    }}
                  >
                    <Text style={[type.labelSm, { color: colors.onSurface }]}>CANCEL</Text>
                  </Focusable>
                </View>
              </View>

              <View style={{ position: 'absolute', right: spacing.sm, bottom: 166, zIndex: 21 }}>
                <Focusable
                  id="pick-north"
                  focus={focus}
                  onPress={lockNorthPick}
                  accessibilityLabel="Lock map to north"
                  radius={radius.full}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: radius.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: northLocked ? colors.primary : colors.surfaceContainerLow,
                    borderColor: northLocked ? colors.primary : colors.outlineVariant,
                  }}
                >
                  <MaterialIcons
                    name="explore"
                    size={22}
                    color={northLocked ? colors.onPrimary : colors.primary}
                  />
                </Focusable>
              </View>

              <View style={{ position: 'absolute', right: spacing.sm, bottom: 112, zIndex: 21 }}>
                <Focusable
                  id="pick-recenter"
                  focus={focus}
                  onPress={recenterPick}
                  accessibilityLabel="Recenter map"
                  radius={radius.full}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: radius.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.surfaceContainerLow,
                    borderColor: colors.outlineVariant,
                  }}
                >
                  <MaterialIcons name="my-location" size={22} color={colors.primary} />
                </Focusable>
              </View>
            </View>
          ) : isPreview && (destinationPlace || route) ? (
            <RoutePreview
              focus={focus}
              originName={origin?.name ?? 'Current location'}
              destinationName={destination}
              loading={loading}
              durationSeconds={previewDuration}
              distanceMeters={previewDistance}
              coveredDistance={coveredDistance}
              activeDistance={activeDistance}
              lastMileGap={lastMileGap}
              finished={finished}
              onChangeOrigin={() => openSearch('origin')}
              onChangeDestination={() => openSearch('destination')}
              onStart={startNavigation}
              onSearchAgain={() => openSearch('destination')}
            />
          ) : complete ? (
            <>
              <View
                style={{
                  position: 'absolute',
                  top: spacing.sm,
                  left: spacing.sm,
                  right: spacing.sm,
                  zIndex: 10,
                  borderRadius: radius.lg,
                  backgroundColor: colors.surfaceContainerLow,
                  borderWidth: 1,
                  borderColor: colors.outlineVariant,
                  padding: spacing.sm,
                  gap: 2,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <MaterialIcons name="place" size={22} color={colors.error} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>DESTINATION REACHED</Text>
                    <Text style={[type.titleMd, { color: colors.onSurface }]} numberOfLines={1}>{destination}</Text>
                  </View>
                </View>
                {destinationGap > 5 && (
                  <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
                    {formatDistance(destinationGap, units)} from the road
                  </Text>
                )}
              </View>

              <View style={{ position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm, zIndex: 10, flexDirection: 'row', gap: spacing.sm }}>
                <Focusable
                  id="ive-arrived"
                  focus={focus}
                  onPress={stopNavigation}
                  accessibilityLabel="I've arrived"
                  radius={radius.lg}
                  style={{
                    flex: 1,
                    minHeight: 64,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: spacing.sm,
                    borderRadius: radius.lg,
                    backgroundColor: colors.success,
                    borderColor: colors.success,
                  }}
                >
                  <MaterialIcons name="check-circle" size={24} color={colors.onSuccess} />
                  <Text style={[type.titleMd, { color: colors.onSuccess }]} numberOfLines={1}>I'VE ARRIVED</Text>
                </Focusable>
                <Focusable
                  id="search-again"
                  focus={focus}
                  onPress={() => openSearch('destination')}
                  accessibilityLabel="Search for another destination"
                  radius={radius.lg}
                  style={{
                    flex: 1,
                    minHeight: 64,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: spacing.sm,
                    borderRadius: radius.lg,
                    backgroundColor: colors.surfaceContainerHigh,
                    borderColor: colors.outlineVariant,
                  }}
                >
                  <MaterialIcons name="search" size={24} color={colors.onSurface} />
                  <Text style={[type.titleMd, { color: colors.onSurface }]} numberOfLines={1}>SEARCH AGAIN</Text>
                </Focusable>
              </View>
            </>
          ) : (
            <>
              <View
                style={{
                  position: 'absolute',
                  top: spacing.sm,
                  left: spacing.sm,
                  right: spacing.sm,
                  zIndex: 10,
                  gap: spacing.xs,
                }}
              >
                <NavBanner
                  step={nextStep}
                  distanceToTurn={distanceToTurn}
                  destination={destination}
                  units={units}
                />
                {showRerouteCard && (
                  <View
                    style={{
                      borderRadius: radius.lg,
                      backgroundColor: colors.primaryContainer,
                      borderWidth: 1,
                      borderColor: colors.primary,
                      padding: spacing.sm,
                      gap: spacing.xs,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                      <MaterialIcons name="alt-route" size={20} color={colors.onPrimaryContainer} />
                      <Text style={[type.labelLg, { color: colors.onPrimaryContainer }]}>
                        {offRouteSuggested ? 'OFF ROUTE · NEW ROUTE READY' : 'OFF ROUTE · RECALCULATING'}
                      </Text>
                    </View>
                    {offRouteSuggested && (
                      <Text style={[type.monoSml, { color: colors.onPrimaryContainer }]}>
                        {formatDuration(offRouteSuggested.durationSeconds)} •{' '}
                        {formatDistance(offRouteSuggested.distanceMeters, units)} • smoother roads
                      </Text>
                    )}
                    {showRerouteActions && (
                      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                        <Focusable
                          id="reroute-follow"
                          focus={focus}
                          onPress={acceptReroute}
                          accessibilityLabel="Follow the new route"
                          radius={radius.md}
                          style={{
                            flex: 1,
                            minHeight: 44,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: colors.primary,
                            borderColor: colors.primary,
                          }}
                        >
                          <Text style={[type.labelLg, { color: colors.onPrimary }]}>FOLLOW</Text>
                        </Focusable>
                        <Focusable
                          id="reroute-ignore"
                          focus={focus}
                          onPress={ignoreReroute}
                          accessibilityLabel="Ignore the new route"
                          radius={radius.md}
                          style={{
                            flex: 1,
                            minHeight: 44,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: colors.surfaceContainerLow,
                            borderColor: colors.outlineVariant,
                          }}
                        >
                          <Text style={[type.labelSm, { color: colors.onSurface }]}>IGNORE</Text>
                        </Focusable>
                      </View>
                    )}
                  </View>
                )}
              </View>

              <View
                style={{
                  position: 'absolute',
                  right: spacing.sm,
                  bottom: controlBottom,
                  zIndex: 10,
                  gap: spacing.xs,
                }}
              >
                {roundControl(
                  'voice',
                  voiceOn ? 'volume-up' : 'volume-off',
                  voiceOn ? colors.onSurface : colors.outline,
                  () => setVoiceOn((v) => !v),
                  'Voice guidance',
                  voiceOn,
                )}
                {roundControl(
                  'simulate',
                  simulating ? 'stop' : 'directions-bike',
                  simulating ? colors.onSecondary : colors.primary,
                  () => setSimulating((v) => !v),
                  simulating ? 'Stop ride simulation' : 'Simulate ride',
                  simulating,
                )}
              </View>

              {!follow && (
                <View
                  style={{
                    position: 'absolute',
                    left: spacing.sm,
                    right: spacing.sm,
                    bottom: recenterBottom,
                    zIndex: 12,
                    alignItems: 'center',
                  }}
                >
                  <Focusable
                    id="recenter"
                    focus={focus}
                    onPress={recenter}
                    accessibilityLabel="Recenter navigation"
                    radius={radius.full}
                    style={{
                      minWidth: 200,
                      minHeight: 52,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: spacing.sm,
                      paddingHorizontal: spacing.lg,
                      borderRadius: radius.full,
                      backgroundColor: colors.primary,
                      borderColor: colors.primary,
                    }}
                  >
                    <MaterialIcons name="my-location" size={24} color={colors.onPrimary} />
                    <Text style={[type.titleMd, { color: colors.onPrimary }]}>RECENTER</Text>
                  </Focusable>
                </View>
              )}

              <View
                style={{
                  position: 'absolute',
                  left: spacing.sm,
                  right: spacing.sm,
                  bottom: spacing.sm,
                  zIndex: 11,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm }}>
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      borderRadius: radius.lg,
                      backgroundColor: colors.surfaceContainerLow,
                      borderWidth: 1,
                      borderColor: colors.outlineVariant,
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs,
                      justifyContent: 'center',
                      gap: 2,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                      <Text
                        style={[type.monoSml, { color: colors.secondary, flexShrink: 1 }]}
                        numberOfLines={1}
                      >
                        {loading ? '...' : formatEta(activeDuration)}
                      </Text>
                      <Text style={{ color: colors.outline }}>•</Text>
                      <Text
                        style={[type.monoSml, { color: colors.onSurface, flexShrink: 1 }]}
                        numberOfLines={1}
                      >
                        {loading ? '...' : formatDuration(activeDuration)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                      <Text
                        style={[type.monoSml, { color: colors.onSurfaceVariant, flexShrink: 1 }]}
                        numberOfLines={1}
                      >
                        {formatDistance(activeDistance, units)} left
                      </Text>
                      <Text style={{ color: colors.outline }}>•</Text>
                      <Text
                        style={[type.monoSml, { color: colors.onSurfaceVariant, flexShrink: 1 }]}
                        numberOfLines={1}
                      >
                        {formatDistance(coveredDistance, units)} done
                      </Text>
                      <Text style={{ color: colors.outline }}>•</Text>
                      <Text
                        style={[type.monoSml, { color: colors.onSurface, flexShrink: 1 }]}
                        numberOfLines={1}
                      >
                        {speed} {units === 'US' ? 'MPH' : 'KM/H'}
                      </Text>
                    </View>
                  </View>

                  <Focusable
                    id="exit"
                    focus={focus}
                    onPress={pauseNavigation}
                    accessibilityLabel="Exit navigation"
                    radius={radius.lg}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: radius.lg,
                      backgroundColor: colors.error,
                      borderColor: colors.error,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <MaterialIcons name="close" size={34} color={colors.onError} />
                  </Focusable>
                </View>
              </View>

              {simulating && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: showRerouteCard ? 240 : 96,
                    left: spacing.sm,
                    zIndex: 10,
                    borderRadius: radius.full,
                    backgroundColor: colors.secondaryContainer,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: 4,
                  }}
                >
                  <Text style={[type.labelSm, { color: colors.onSecondaryContainer }]}>SIMULATING RIDE</Text>
                </View>
              )}
            </>
          )}

          {!!error && (
            <View
              style={{
                position: 'absolute',
                top: isPreview ? 188 : showRerouteCard ? 240 : 96,
                left: spacing.sm,
                right: spacing.sm,
                zIndex: 11,
                borderRadius: radius.md,
                backgroundColor: colors.errorContainer,
                padding: spacing.sm,
              }}
            >
              <Text style={[type.bodySm, { color: colors.onErrorContainer }]}>{error}</Text>
            </View>
          )}

          {showAi && !search && (
            <AiOverlay
              onClose={() => setShowAi(false)}
              prompt="Ask for coffee, traffic, or messages"
            />
          )}

          {search && (
            <DestinationOverlay
              mode={search}
              saveAs={saveAs}
              initialQuery={initialQuery}
              onClose={closeSearch}
              onPick={search === 'origin' ? handlePickOrigin : handlePickDestination}
              onPickCurrentLocation={search === 'origin' ? handlePickCurrentLocation : undefined}
              onPickOnMap={search === 'destination' ? openMapPick : undefined}
              autoFocus
            />
          )}
        </View>

        {!search && !mapPickMode && (
          <View style={{ flexShrink: 0 }}>
            {appsOpen ? (
              <AppsView
                focus={focus}
                onHome={() => router.push('/')}
                onAlex={() => setShowAi(true)}
                onCoffee={() => router.push('/')}
                onPodcasts={() => setPlaying((v) => !v)}
                onSettings={() => router.push('/settings')}
                homeSubtitle={homePlace?.name ?? 'Set home'}
              />
            ) : (
              <MediaCard
                focus={focus}
                variant={phase === 'active' ? 'active' : 'compact'}
                playing={playing}
                onTogglePlay={() => setPlaying((v) => !v)}
              />
            )}
          </View>
        )}
      </View>
    </AppShell>
  );
}
