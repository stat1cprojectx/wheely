import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { CallCard } from '../src/components/CallCard';
import { CallSection } from '../src/components/CallSection';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { Dock } from '../src/components/Dock';
import { Focusable } from '../src/components/Focusable';
import { MapPickControls, mapPickOrder, useMapPick } from '../src/components/mapPick';
import { MapBackdrop } from '../src/components/MapBackdrop';
import { MapSurface } from '../src/components/MapSurface';
import { MediaCard } from '../src/components/MediaCard';
import { NavBanner } from '../src/components/NavBanner';
import { RoutePreview } from '../src/components/RoutePreview';
import { SlideSwap } from '../src/components/SlideSwap';
import { useFocusScope, type FocusApi } from '../src/input/useFocusScope';
import { adaptiveNavCamera, type NavCamera } from '../src/services/camera';
import { closeMusicPicker, skipTrack, togglePlayback } from '../src/services/media';
import { getCurrentLocation, getFreshLocation, watchLocation, type LatLng } from '../src/services/location';
import {
  bearingBetween,
  distanceMeters,
  fetchRoute,
  formatDistance,
  formatDuration,
  formatSpeed,
  headingDeltaDegrees,
  isAbortError,
  projectRoute,
  reverseGeocodePoint,
  routeNotice,
  type PlaceResult,
  type RoutePlan,
} from '../src/services/routing';
import { createRouteTracker, splitRoute } from '../src/services/progress';
import { PIN_LABEL, storeSavedPlace } from '../src/services/savedPlaces';
import { createRouteSampler, SIMULATION_SPEED_MPS } from '../src/services/simulation';
import { useEasedValue } from '../src/services/useEasedValue';
import { useSmoothRider } from '../src/services/useSmoothRider';
import { useAppStore } from '../src/store/appStore';
import { isCallLive, releaseRinging, useCallStore } from '../src/store/callStore';
import { useNavigationStore } from '../src/store/navigationStore';
import { controlHeight, radius, spacing, type, useTheme } from '../src/theme/tokens';

type Phase = 'preview' | 'active' | 'complete';
type SearchKind = 'origin' | 'destination';

const PREVIEW_ORDER = ['change-origin', 'change-destination', 'start', 'prev', 'play', 'next', 'more'];
// Top of the screen to the bottom, so Down walks straight down and wraps round.
const ACTIVE_ORDER = ['voice', 'simulate', 'exit', 'prev', 'play', 'next', 'more'];
const ACTIVE_UNFOLLOW_ORDER = ['voice', 'simulate', 'recenter', 'exit', 'prev', 'play', 'next', 'more'];
const ACTIVE_REROUTE_ORDER = ['reroute-follow', 'reroute-ignore', ...ACTIVE_ORDER];
const ACTIVE_UNFOLLOW_REROUTE_ORDER = ['reroute-follow', 'reroute-ignore', ...ACTIVE_UNFOLLOW_ORDER];
const COMPLETE_ORDER = ['ive-arrived', 'search-again', 'prev', 'play', 'next', 'more'];

const SIM_TICK_MS = 120;
const TURN_ADVANCE_METERS = 30;
const ARRIVAL_METERS = 15;
const DIRECT_ARRIVAL_METERS = 25;
const ROUTE_HEADING_MAX_DISTANCE = 25;
// Off route past this, widened by poor GPS accuracy up to the maximum.
const OFF_ROUTE_MIN_DISTANCE = 35;
const OFF_ROUTE_MAX_DISTANCE = 60;
// Riding against the route's direction also counts, however close it is.
const WRONG_WAY_DEGREES = 110;
const BACK_ON_ROUTE_DISTANCE = 25;
const OFF_ROUTE_SUSTAIN_MS = 2000;
const ON_ROUTE_SUSTAIN_MS = 5000;
const REROUTE_MIN_INTERVAL_MS = 8000;
const REROUTED_NOTICE_MS = 4000;
/** Movement needed before the direction between two fixes means anything. */
const BEARING_MIN_METERS = 3;
const REROUTE_MIN_MOVE_METERS = 30;
const REROUTE_MAX_INTERVAL_MS = 30000;

/** How far from the route counts as off it, given how good the GPS is. */
function offRouteLimit(fix: LatLng) {
  return Math.min(OFF_ROUTE_MAX_DISTANCE, Math.max(OFF_ROUTE_MIN_DISTANCE, 25 + (fix.accuracy ?? 0)));
}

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
  /** Saving Home or Work was started from the search list; Back returns to it. */
  const savingFromSearchRef = useRef(false);
  const [mapPickMode, setMapPickMode] = useState(false);
  const [northLocked, setNorthLocked] = useState(false);
  const [offRouteSuggested, setOffRouteSuggested] = useState<RoutePlan | null>(null);
  const [rerouteLoading, setRerouteLoading] = useState(false);
  const [rerouted, setRerouted] = useState(false);
  const autoReroute = useAppStore((s) => s.autoReroute);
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
  const playing = useAppStore((s) => s.mediaPlaying);
  const mediaStarted = useAppStore((s) => s.mediaStarted);
  const callStatus = useCallStore((s) => s.status);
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
  const searchRef = useRef(search);
  const mapPickModeRef = useRef(mapPickMode);
  const previousCameraRef = useRef<NavCamera | undefined>(undefined);
  const focusRef = useRef<FocusApi | null>(null);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const offRouteSinceRef = useRef<number | null>(null);
  const onRouteSinceRef = useRef<number | null>(null);
  const lastRerouteAtRef = useRef(0);
  const rerouteOriginRef = useRef<LatLng | null>(null);
  const rerouteAbortRef = useRef<AbortController | null>(null);
  // Requests made since the rider last was on a route; spaces out the next one.
  const rerouteCountRef = useRef(0);
  const routeAbortRef = useRef<AbortController | null>(null);
  /** START from a chosen starting point is fetching the route from here. */
  const startAbortRef = useRef<AbortController | null>(null);
  /** A route the rider chose to IGNORE: START must not ride it again. */
  const ignoredRouteRef = useRef<RoutePlan | null>(null);
  /** The paused or finished ride was simulated, so live GPS is far from it. */
  const simulatedRef = useRef(false);
  phaseRef.current = phase;
  searchRef.current = search;
  mapPickModeRef.current = mapPickMode;

  // Both callbacks run from map events, after the handlers below exist.
  const {
    pendingPin,
    clearPin,
    reset: resetMapPick,
    handleTap,
    handleLongPress,
  } = useMapPick({
    active: mapPickMode,
    onPlace: (coordinate, name, subtitle) =>
      handlePickDestination({ id: 'map-place', name, subtitle, coordinate }),
    onPin: () => focusRef.current?.focus('pick-confirm'),
  });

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
    offRouteSinceRef.current = null;
    onRouteSinceRef.current = null;
    rerouteOriginRef.current = null;
    rerouteCountRef.current = 0;
    setOffRouteSuggested(null);
    setRerouteLoading(false);
  }, []);

  const leavingRef = useRef(false);
  const [backdropHeight, setBackdropHeight] = useState(0);
  const [windowHeight, setWindowHeight] = useState(0);
  useEffect(() => () => {
    if (!leavingRef.current) return;
    clearDestination();
    useNavigationStore.getState().clear();
  }, [clearDestination]);

  const stopNavigation = useCallback(() => {
    leavingRef.current = true;
    allowSystemBackRef.current = true;
    routeAbortRef.current?.abort();
    startAbortRef.current?.abort();
    clearOffRoute();
    setSimulating(false);
    router.back();
  }, [clearOffRoute, router]);

  const closeSearch = useCallback(() => {
    if (savingFromSearchRef.current) {
      savingFromSearchRef.current = false;
      setSaveAs(null);
      return;
    }
    // Nothing chosen yet: leave with the search still showing, not an empty preview.
    if (!destinationChosen && phaseRef.current === 'preview') {
      stopNavigation();
      return;
    }
    setSearch(null);
    setSaveAs(null);
    setInitialQuery('');
  }, [destinationChosen, stopNavigation]);

  useEffect(() => () => {
    rerouteAbortRef.current?.abort();
    routeAbortRef.current?.abort();
    reverseAbortRef.current?.abort();
  }, []);

  const applyLocation = useCallback(
    (coord: LatLng) => {
      const previous = lastCoordRef.current;
      // Android often reports heading 0 until speed builds; prefer movement
      // bearing in that case so the live blue arrow tracks the real direction.
      const gpsHeading = coord.heading != null && coord.heading > 0 ? coord.heading : null;
      // Standstill jitter must not spin the arrow, so bearings need real movement.
      const moved = !previous || distanceMeters(previous, coord) >= BEARING_MIN_METERS;
      const heading =
        gpsHeading ??
        (previous ? (moved ? bearingBetween(previous, coord) : previous.heading ?? 0) : coord.heading ?? 0);
      const next = { ...coord, heading };
      lastCoordRef.current = moved ? next : { ...previous, heading };
      setCurrent(next);
    },
    [setCurrent],
  );

  // Live GPS is ignored while Simulate Ride drives the puck (or has paused it),
  // while a custom start is being explored, and after arrival so the finished
  // pins stay put.
  useEffect(() => {
    if (simulating || origin || (resumeDistance !== null && simulatedRef.current) || phase === 'complete') return;
    let cancelled = false;
    getCurrentLocation()
      .then((coord) => {
        if (!cancelled) applyLocation(coord);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Location unavailable');
      });
    const stop = watchLocation(applyLocation, (e) =>
      setError(e instanceof Error ? e.message : 'Location unavailable'),
    );
    return () => {
      cancelled = true;
      stop();
    };
  }, [applyLocation, origin, phase, resumeDistance, setError, simulating]);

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

  // The trip starts from a new, fresh fix: never from a remembered position.
  useEffect(() => {
    if (origin || routeOrigin) return;
    const controller = new AbortController();
    getFreshLocation(controller.signal)
      .then((coord) => {
        if (controller.signal.aborted) return;
        applyLocation(coord);
        setRouteOrigin(coord);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Location unavailable');
      });
    return () => controller.abort();
  }, [applyLocation, origin, paramKey, routeOrigin, setError]);
  useEffect(() => {
    if (appliedParamKeyRef.current === paramKey) return;
    appliedParamKeyRef.current = paramKey;
    startAbortRef.current?.abort();
    startAbortRef.current = null;
    clearOffRoute();
    reverseAbortRef.current?.abort();
    reverseAbortRef.current = null;
    routeAbortRef.current?.abort();
    useNavigationStore.getState().clear();
    lastCoordRef.current = null;
    arrivalRef.current = false;
    simulatedRef.current = false;
    setPhase('preview');
    setSearch(params.openSearch === 'destination' || params.openSearch === 'origin' ? params.openSearch : null);
    setSaveAs(params.saveAs === 'home' || params.saveAs === 'work' ? params.saveAs : null);
    setInitialQuery(params.initialQuery ?? '');
    setSelectedDestination(null);
    savingFromSearchRef.current = false;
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
    // Only a different trip cancels the request. A cleanup would also cancel it
    // when a pin's name arrives, and the same key would never be fetched again.
    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;
    fetchRoute(desiredOrigin, { ...destinationPlace, coordinate: routeDestination }, controller.signal)
      .then((plan) => {
        if (controller.signal.aborted) return;
        setRoute(plan);
        setLoading(false);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        routedFor.current = null;
        setError(e instanceof Error ? e.message : 'Route failed');
      });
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

  // Progress only exists for a ride: a preview must not guess that any of the
  // route is already covered.
  const tracker = useMemo(() => (route ? createRouteTracker(route.coordinates) : null), [route]);
  const projection = useMemo(
    () => (tracker && current && phase === 'active' ? tracker.update(current) : null),
    [current, phase, tracker],
  );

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
  // route from the rider's real position.
  const offRouteDistance = projection?.distanceToRoute ?? 0;
  useEffect(() => {
    if (phase !== 'active' || simulating || !current || !destinationPlace || !routeDestination) return;
    const now = Date.now();

    const limit = offRouteLimit(current);
    const speedNow = current.speed ?? 0;
    const wrongWay =
      speedNow > 3 &&
      !!projection &&
      current.heading != null &&
      headingDeltaDegrees(projection.bearing, current.heading) > WRONG_WAY_DEGREES;
    // Standing a little way from the line (a parking spot) is not leaving it.
    const strayed = offRouteDistance > limit && (speedNow > 1.5 || offRouteDistance > 2 * limit);

    if (strayed || wrongWay) {
      onRouteSinceRef.current = null;
      if (offRouteSinceRef.current == null) offRouteSinceRef.current = now;
    } else if (offRouteDistance <= BACK_ON_ROUTE_DISTANCE) {
      offRouteSinceRef.current = null;
      if (onRouteSinceRef.current == null) onRouteSinceRef.current = now;
      if (now - onRouteSinceRef.current >= ON_ROUTE_SUSTAIN_MS) {
        onRouteSinceRef.current = null;
        rerouteOriginRef.current = null;
        rerouteCountRef.current = 0;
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
    // 8 s, then 16 s, then every 30 s while still off route.
    const interval = Math.min(
      REROUTE_MIN_INTERVAL_MS * 2 ** Math.max(0, rerouteCountRef.current - 1),
      REROUTE_MAX_INTERVAL_MS,
    );
    if (!movedEnough || now - lastRerouteAtRef.current < interval) return;

    lastRerouteAtRef.current = now;
    rerouteCountRef.current += 1;
    rerouteOriginRef.current = current;
    rerouteAbortRef.current?.abort();
    const controller = new AbortController();
    rerouteAbortRef.current = controller;
    setRerouteLoading(true);
    const facing = speedNow > 3 ? (current.heading ?? undefined) : undefined;
    fetchRoute(current, { ...destinationPlace, coordinate: routeDestination }, controller.signal, facing)
      .then((plan) => {
        if (controller.signal.aborted || phaseRef.current !== 'active') return;
        if (!useAppStore.getState().autoReroute) {
          setOffRouteSuggested(plan);
          return;
        }
        offRouteSinceRef.current = null;
        setOffRouteSuggested(null);
        setRoute(plan);
        setRerouted(true);
      })
      .catch((error) => {
        if (!isAbortError(error)) setRerouteLoading(false);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRerouteLoading(false);
      });
  }, [
    autoReroute,
    current,
    destinationPlace,
    offRouteDistance,
    phase,
    projection,
    routeDestination,
    setRoute,
    simulating,
  ]);

  useEffect(() => {
    if (!rerouted) return;
    const timer = setTimeout(() => setRerouted(false), REROUTED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [rerouted, route]);

  // How far along the route the ride has got; a paused ride remembers it.
  const coveredDistance = phase === 'active' ? (projection?.distanceFromStart ?? 0) : (resumeDistance ?? 0);
  const paused = useMemo(
    () => (route && phase !== 'active' && resumeDistance != null ? splitRoute(route.coordinates, resumeDistance) : null),
    [phase, resumeDistance, route],
  );

  // The rider marker sits on the road-snapped route point. Once finished it
  // stays at the route end so the gap to the destination pin stays visible.
  const riderPoint = finished
    ? (route?.coordinates[route.coordinates.length - 1] ?? current)
    : (projection?.point ?? paused?.point ?? current);
  const destinationGap =
    riderPoint && destinationPlace
      ? distanceMeters(riderPoint, destinationPlace.coordinate)
      : 0;

  const stepIndex = route ? Math.min(activeStepIndex, route.steps.length - 1) : 0;
  const stepMeters = route?.stepDistances[stepIndex];
  // Google routes have no "arrive" step: past the last turn, point at the end.
  const pastLastTurn =
    !!route && !!projection && stepIndex === route.steps.length - 1 && stepMeters != null &&
    projection.distanceFromStart > stepMeters + TURN_ADVANCE_METERS;
  const nextStep = !route
    ? null
    : pastLastTurn
      ? { ...route.steps[stepIndex], instruction: `Arrive at ${destination}`, maneuver: 'arrive', road: undefined }
      : (route.steps[stepIndex] ?? null);
  // Measured along the road: a U-turn can be far to ride yet close in a straight line.
  const distanceToTurn = pastLastTurn
    ? projection.remainingMeters
    : projection && stepMeters != null
      ? Math.max(0, stepMeters - projection.distanceFromStart)
      : nextStep && current ? distanceMeters(current, nextStep.location) : 0;

  const activeDistance = projection?.remainingMeters ?? Math.max(0, (route?.distanceMeters ?? 0) - coveredDistance);
  const activeDuration = route
    ? route.durationSeconds *
      (projection ? 1 - projection.ratio : Math.max(0, 1 - coveredDistance / Math.max(1, route.distanceMeters)))
    : 0;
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
  const fixRider = simulating || finished
    ? riderPoint
    : onRoute && projection
      ? { ...projection.point, accuracy: current?.accuracy }
      : (current ?? riderPoint);
  const fixHeading = onRoute ? riderHeading : (gpsHeading ?? riderHeading);
  // Simulate Ride already moves smoothly; live GPS needs filling in between fixes.
  const smooth = useSmoothRider(
    phase === 'active' && !simulating && current && fixRider
      ? {
          fix: current,
          point: fixRider,
          heading: fixHeading,
          meters: onRoute && projection ? projection.distanceFromStart : null,
        }
      : null,
    sampler,
  );
  const mapRider = smooth?.point ?? fixRider;
  const mapHeading = smooth?.heading ?? fixHeading;
  // Cut the line where the arrow is drawn, so grey never trails behind it.
  const shownSplit = route && smooth?.meters != null ? splitRoute(route.coordinates, smooth.meters) : null;

  // EMA over ~1 s GPS ticks keeps speed-based zoom smooth; transition only on
  // half-zoom steps via adaptiveNavCamera hysteresis.
  useEffect(() => {
    const target = simulating ? SIMULATION_SPEED_MPS : (current?.speed ?? 0);
    setSmoothedSpeed((prev) => (prev == null ? target : prev * 0.7 + target * 0.3));
  }, [current, simulating]);
  const navCamera = useMemo(() => {
    const next = adaptiveNavCamera(smoothedSpeed ?? 0, windowHeight, previousCameraRef.current);
    previousCameraRef.current = next;
    return next;
  }, [smoothedSpeed, windowHeight]);
  const pitch = useEasedValue(navCamera.pitch, 1);

  const openSearch = useCallback((kind: SearchKind) => {
    if (startAbortRef.current) {
      startAbortRef.current.abort();
      startAbortRef.current = null;
      useNavigationStore.getState().setLoading(false);
    }
    savingFromSearchRef.current = false;
    setSaveAs(null);
    setInitialQuery('');
    setSearch(kind);
  }, []);

  const handlePickDestination = useCallback(
    (place: PlaceResult) => {
      // Changing the end during/after a ride starts the new route from where
      // the rider actually is; the old traveled history is discarded.
      if ((finished || coveredDistance > ARRIVAL_METERS) && riderPoint) {
        const from = simulatedRef.current ? riderPoint : (current ?? riderPoint);
        setOrigin({ coordinate: from, name: 'Current location' });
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
      if (saveAs) storeSavedPlace(saveAs, place);
      savingFromSearchRef.current = false;
      setSaveAs(null);
      setInitialQuery('');
      setSearch(null);
      setMapPickMode(false);
      clearPin();
      setPhase('preview');
      setFollow(false);
      setSimulating(false);
      setError(null);
    },
    [clearOffRoute, clearPin, coveredDistance, current, finished, riderPoint, saveAs, setDestination, setError, setFollow],
  );

  const openMapPick = useCallback(() => {
    resetMapPick();
    setSearch(null);
    setNorthLocked(false);
    setFollow(true);
    setRecenterToken((token) => token + 1);
    setMapPickMode(true);
  }, [resetMapPick, setFollow]);

  const cancelMapPick = useCallback(() => {
    resetMapPick();
    setMapPickMode(false);
    setNorthLocked(false);
    setFollow(false);
    if (destinationChosen) {
      setSearch('destination');
    } else {
      stopNavigation();
    }
  }, [destinationChosen, resetMapPick, setFollow, stopNavigation]);

  // Commit the preview immediately; OSRM /route snaps the endpoint to the
  // nearest drivable road on its own, so no blocking /nearest call is needed.
  const confirmMapPin = useCallback(() => {
    if (!pendingPin) return;
    const coord = pendingPin;
    const id = `map-pin-${Date.now()}`;
    handlePickDestination({
      id,
      name: PIN_LABEL,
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
        if (useAppStore.getState().destination === PIN_LABEL) {
          setDestination(reverse.name, reverse.subtitle, coord);
        }
      })
      .catch(() => undefined);
  }, [handlePickDestination, pendingPin, setDestination]);

  const acceptReroute = useCallback(() => {
    if (!offRouteSuggested) return;
    clearOffRoute();
    setRoute(offRouteSuggested);
    setFollow(true);
    lastRerouteAtRef.current = Date.now();
    rerouteOriginRef.current = current;
  }, [clearOffRoute, current, offRouteSuggested, setFollow, setRoute]);

  const handlePickOrigin = useCallback(
    (place: PlaceResult) => {
      if (saveAs) storeSavedPlace(saveAs, place);
      savingFromSearchRef.current = false;
      setSaveAs(null);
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
    [applyLocation, saveAs, setError, setFollow],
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
  }, [setFollow]);

  useEffect(() => () => startAbortRef.current?.abort(), []);

  const beginRide = useCallback(() => {
    arrivalRef.current = false;
    simulatedRef.current = false;
    clearOffRoute();
    simDistanceRef.current = resumeDistance ?? 0;
    tracker?.reset(resumeDistance ?? 0);
    setResumeDistance(null);
    setPhase('active');
    setFollow(true);
    setActiveStepIndex(route && route.steps.length > 1 ? 1 : 0);
  }, [clearOffRoute, resumeDistance, route, setFollow, tracker]);

  // Fetches the route again from where the rider is, then starts riding it.
  // With `keepShownRoute`, a failed fetch rides the route already on screen.
  const startFromHere = useCallback(async (keepShownRoute = false) => {
    if (startAbortRef.current || !destinationPlace || !routeDestination) return;
    const controller = new AbortController();
    startAbortRef.current = controller;
    setError(null);
    setLoading(true);
    try {
      const here = await getFreshLocation(controller.signal);
      if (controller.signal.aborted) return;
      const plan = await fetchRoute(here, { ...destinationPlace, coordinate: routeDestination }, controller.signal);
      if (controller.signal.aborted) return;
      // Marks this trip as fetched, so the route effect does not ask again.
      routedFor.current = `${here.latitude.toFixed(5)},${here.longitude.toFixed(5)}->${routeDestination.latitude.toFixed(6)},${routeDestination.longitude.toFixed(6)}`;
      routeAbortRef.current?.abort();
      clearOffRoute();
      applyLocation(here);
      setOrigin(null);
      setRouteOrigin(here);
      setRoute(plan);
      setLoading(false);
      setResumeDistance(null);
      simDistanceRef.current = 0;
      arrivalRef.current = false;
      simulatedRef.current = false;
      setPhase('active');
      setFollow(true);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (keepShownRoute) {
        setLoading(false);
        beginRide();
      } else {
        setError(e instanceof Error ? e.message : 'Route failed');
      }
    } finally {
      if (startAbortRef.current === controller) startAbortRef.current = null;
    }
  }, [applyLocation, beginRide, clearOffRoute, destinationPlace, routeDestination, setError, setFollow, setLoading, setRoute]);

  // Riding always starts from where the rider is. The route on screen is only
  // used if it still begins there.
  const startNavigation = useCallback(() => {
    if (finished) {
      openSearch('destination');
      return;
    }
    if (startAbortRef.current) return;
    // No routeOrigin yet means there is no fresh position to trust.
    if (origin || !routeOrigin || !route || loading || ignoredRouteRef.current === route) {
      void startFromHere();
      return;
    }
    if (!simulatedRef.current && current) {
      const gap = projectRoute(current, route.coordinates)?.distanceToRoute ?? 0;
      if (gap > offRouteLimit(current)) {
        void startFromHere(true);
        return;
      }
    }
    beginRide();
  }, [beginRide, current, finished, loading, openSearch, origin, route, routeOrigin, startFromHere]);

  // Back/EXIT during a ride pauses on the From/To preview, keeping the gray/blue
  // progress split so START resumes the remaining route.
  const pauseNavigation = useCallback(() => {
    clearOffRoute();
    simulatedRef.current = simulating;
    setSimulating(false);
    setResumeDistance(projection?.distanceFromStart ?? simDistanceRef.current);
    setPhase('preview');
    setFollow(false);
  }, [clearOffRoute, projection, setFollow, simulating]);

  // IGNORE ends the ride on the preview; START then gets a new route from here.
  const ignoreReroute = useCallback(() => {
    ignoredRouteRef.current = route;
    pauseNavigation();
  }, [pauseNavigation, route]);

  // Wherever the media card shows, a call takes its place instead of adding a second card.
  const hasMediaSection = !search && !mapPickMode;

  // Shared handler for D-pad Back and system back (gesture/hardware).
  const handleBack = useCallback(() => {
    releaseRinging();
    if (closeMusicPicker()) return true;
    if (mapPickModeRef.current) {
      cancelMapPick();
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
      if (!navigation.isFocused()) return false;
      if (handleBack()) return true;
      stopNavigation();
      return true;
    });
    return () => sub.remove();
  }, [handleBack, navigation, stopNavigation]);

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
    simulatedRef.current = simulating;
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
  }, [applyLocation, clearOffRoute, current, destinationPlace, phase, projection, routeDestination, setFollow, simulating]);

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

  const showRerouteCard =
    phase === 'active' &&
    !simulating &&
    (autoReroute ? rerouteLoading || rerouted : !!offRouteSuggested || rerouteLoading);
  const showRerouteActions =
    phase === 'active' && !simulating && !autoReroute && !!offRouteSuggested;
  const screenOrder = mapPickMode
    ? mapPickOrder(pendingPin)
    : isPreview
      ? PREVIEW_ORDER
      : complete
        ? COMPLETE_ORDER
        : showRerouteActions
          ? (follow ? ACTIVE_REROUTE_ORDER : ACTIVE_UNFOLLOW_REROUTE_ORDER)
          : follow
            ? ACTIVE_ORDER
            : ACTIVE_UNFOLLOW_ORDER;
  // A call covers the media card, so Hang up takes its place in the order.
  // PLAY SONGS is a single stop until the media card replaces it.
  const order =
    isCallLive(callStatus) && hasMediaSection
      ? screenOrder.filter((id) => id !== 'prev' && id !== 'next').map((id) => (id === 'play' ? 'call-hangup' : id))
      : mediaStarted
        ? screenOrder
        : screenOrder.filter((id) => id !== 'prev' && id !== 'next');

  const openMore = () => router.push({ pathname: '/more', params: { from: 'trip' } });
  // A simulation picks up from where the ride has got to.
  const toggleSimulation = () => {
    if (!simulating) simDistanceRef.current = projection?.distanceFromStart ?? 0;
    setSimulating((v) => !v);
  };

  const focus = useFocusScope({
    id: 'navigation',
    priority: 0,
    order,
    initial: mapPickMode
        ? (pendingPin ? 'pick-confirm' : 'pick-cancel')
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
        case 'pick-again': clearPin(); return;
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
          toggleSimulation();
          return;
        case 'play':
          togglePlayback();
          return;
        case 'prev':
          skipTrack('previous');
          return;
        case 'next':
          skipTrack('next');
          return;
        case 'more':
          openMore();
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

  // The card can appear mid-ride: highlight FOLLOW then, so one Enter takes it.
  useEffect(() => {
    if (showRerouteActions) focusRef.current?.focus('reroute-follow');
    else if (phaseRef.current === 'active' && focusRef.current?.focusedId?.startsWith('reroute-')) {
      focusRef.current.focus(useNavigationStore.getState().follow ? 'exit' : 'recenter');
    }
  }, [showRerouteActions]);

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
  // Clears the route caption that sits above the info bar.
  const recenterBottom = controlHeight + spacing.xl + spacing.sm;
  const mapMode = phase === 'active' ? 'active' : complete ? 'complete' : isPreview ? 'preview' : 'idle';
  const split = shownSplit ?? projection ?? paused;
  const mapTraveled = finished ? (route?.coordinates ?? []) : (split?.traveled ?? []);
  const mapRemaining = finished ? [] : (split?.remaining ?? []);
  // The map reaches the bottom of the screen; telling it what the tiles cover
  // keeps the rider and the framed route where they were.
  const coveredBottom = windowHeight > 0 ? Math.max(0, Math.round(backdropHeight - windowHeight)) : 0;
  const previewDuration = finished ? (route?.durationSeconds ?? 0) : activeDuration;
  const previewDistance = finished ? (route?.distanceMeters ?? 0) : activeDistance;
  const routeEnd = route?.coordinates[route.coordinates.length - 1] ?? null;
  const notice = routeNotice(route);
  const lastMileGap =
    routeEnd && destinationPlace ? distanceMeters(routeEnd, destinationPlace.coordinate) : 0;

  return (
    <AppShell
      hostsCall={hasMediaSection}
      hasMap
      footer={search ? null : <Dock focus={focus} onMore={openMore} />}
      backdrop={
        <View style={{ flex: 1 }} onLayout={(event) => setBackdropHeight(event.nativeEvent.layout.height)}>
          <MapBackdrop coveredBottom={coveredBottom}>
            <MapSurface
              coveredBottom={coveredBottom}
              mode={mapPickMode ? 'idle' : mapMode}
              current={mapPickMode ? (current ?? riderPoint) : mapRider}
              destination={mapPickMode ? null : (destinationPlace?.coordinate ?? null)}
              pendingPin={mapPickMode ? pendingPin : null}
              route={mapPickMode ? [] : route?.coordinates ?? []}
              traveledRoute={mapPickMode ? [] : mapTraveled}
              remainingRoute={mapPickMode ? [] : mapRemaining}
              follow={follow && (mapPickMode || phase === 'active')}
              heading={mapPickMode ? 0 : mapHeading}
              cameraDuration={simulating || smooth ? 220 : 900}
              recenterToken={recenterToken}
              zoom={navCamera.zoom}
              lookAheadMeters={navCamera.lookAheadMeters}
              pitch={pitch}
              arrivedPin={complete}
              allowRotation={mapPickMode}
              northLocked={mapPickMode && northLocked}
              snapped={onRoute}
              onMapTap={mapPickMode ? handleTap : undefined}
              onLongPress={mapPickMode ? handleLongPress : undefined}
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
          </MapBackdrop>
        </View>
      }
    >
      <View pointerEvents="box-none" style={{ flex: 1, minHeight: 0, flexDirection: 'column', gap: spacing.sm }}>

        {/* The map's visible window: overlays sit here, the map itself is behind. */}
        <View
          pointerEvents="box-none"
          onLayout={(event) => setWindowHeight(event.nativeEvent.layout.height)}
          style={{ flex: 1, minHeight: 280 }}
        >
          {mapPickMode ? (
            <MapPickControls
              focus={focus}
              pendingPin={pendingPin}
              northLocked={northLocked}
              saveAs={saveAs}
              onConfirm={confirmMapPin}
              onPickAgain={clearPin}
              onCancel={cancelMapPick}
              onRecenter={recenterPick}
              onLockNorth={lockNorthPick}
            />
          ) : isPreview && (destinationPlace || route) ? (
            <RoutePreview
              focus={focus}
              originName={origin?.name ?? 'Current location'}
              destinationName={destination}
              loading={loading || (!route && !error)}
              durationSeconds={previewDuration}
              distanceMeters={previewDistance}
              coveredDistance={coveredDistance}
              activeDistance={activeDistance}
              lastMileGap={lastMileGap}
              finished={finished}
              notice={notice}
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
                  left: 0,
                  right: 0,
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
                {!!notice && <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{notice}</Text>}
              </View>

              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 10, flexDirection: 'row', gap: spacing.sm }}>
                <Focusable
                  id="ive-arrived"
                  focus={focus}
                  onPress={stopNavigation}
                  accessibilityLabel="I've arrived"
                  radius={radius.lg}
                  style={{
                    flex: 1,
                    height: controlHeight,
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
                    height: controlHeight,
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
                  left: 0,
                  right: 0,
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
                        {offRouteSuggested
                          ? 'OFF ROUTE · NEW ROUTE READY'
                          : rerouteLoading
                            ? 'OFF ROUTE · RECALCULATING'
                            : 'ROUTE UPDATED'}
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
                  right: 0,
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
                )}
                {roundControl(
                  'simulate',
                  simulating ? 'stop' : 'directions-bike',
                  simulating ? colors.onSecondary : colors.primary,
                  toggleSimulation,
                  simulating ? 'Stop ride simulation' : 'Simulate ride',
                  simulating,
                )}
              </View>

              {!follow && (
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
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
                  left: 0,
                  right: 0,
                  bottom: 0,
                  zIndex: 11,
                }}
              >
                {/* Right-aligned so it stays clear of the Google logo. */}
                {!!notice && (
                  <View
                    pointerEvents="none"
                    style={{
                      alignSelf: 'flex-end',
                      maxWidth: '76%',
                      marginBottom: spacing.xs,
                      paddingHorizontal: spacing.sm,
                      paddingVertical: 2,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surfaceContainerLow,
                    }}
                  >
                    <Text
                      maxFontSizeMultiplier={1}
                      style={[type.bodySm, { color: colors.onSurfaceVariant }]}
                      numberOfLines={1}
                    >
                      {notice}
                    </Text>
                  </View>
                )}
                <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm }}>
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: controlHeight,
                      borderRadius: radius.lg,
                      backgroundColor: colors.surfaceContainerLow,
                      borderWidth: 1,
                      borderColor: colors.outlineVariant,
                      paddingHorizontal: spacing.md,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: spacing.xs,
                    }}
                  >
                    <Text maxFontSizeMultiplier={1} style={[type.monoMd, { color: colors.secondary, flexShrink: 1 }]} numberOfLines={1}>
                      {loading ? '...' : formatDuration(activeDuration)}
                    </Text>
                    <Text maxFontSizeMultiplier={1} style={{ color: colors.outline }}>•</Text>
                    <Text maxFontSizeMultiplier={1} style={[type.monoMd, { color: colors.onSurface, flexShrink: 1 }]} numberOfLines={1}>
                      {formatDistance(activeDistance, units)}
                    </Text>
                    <Text maxFontSizeMultiplier={1} style={{ color: colors.outline }}>•</Text>
                    <Text maxFontSizeMultiplier={1} style={[type.monoMd, { color: colors.onSurface, flexShrink: 1 }]} numberOfLines={1}>
                      {speed} {units === 'US' ? 'MPH' : 'KM/H'}
                    </Text>
                  </View>

                  <Focusable
                    id="exit"
                    focus={focus}
                    onPress={pauseNavigation}
                    accessibilityLabel="Exit navigation"
                    radius={radius.lg}
                    style={{
                      width: controlHeight,
                      height: controlHeight,
                      borderRadius: radius.lg,
                      backgroundColor: colors.error,
                      borderColor: colors.error,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <MaterialIcons name="close" size={30} color={colors.onError} />
                  </Focusable>
                </View>
              </View>

              {simulating && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: showRerouteCard ? 240 : 96,
                    left: 0,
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
                left: 0,
                right: 0,
                zIndex: 11,
                borderRadius: radius.md,
                backgroundColor: colors.errorContainer,
                padding: spacing.sm,
              }}
            >
              <Text style={[type.bodySm, { color: colors.onErrorContainer }]}>{error}</Text>
            </View>
          )}

          <SlideSwap
            viewKey={search ? `search-${search}` : mapPickMode ? 'pick' : 'main'}
            depth={search ? 1 : mapPickMode ? 2 : 0}
            empty={!search}
            style={{
              position: 'absolute',
              top: 0,
              left: -spacing.page,
              right: -spacing.page,
              bottom: -coveredBottom,
              zIndex: 30,
            }}
          >
            {search && (
              <View style={{ flex: 1, backgroundColor: colors.background }}>
                <View
                  style={{
                    flex: 1,
                    marginHorizontal: spacing.page,
                    marginBottom: coveredBottom,
                    borderRadius: radius.xl,
                    borderWidth: 1,
                    borderColor: colors.outlineVariant,
                    overflow: 'hidden',
                  }}
                >
                  <DestinationOverlay
                    mode={search}
                    saveAs={saveAs}
                    onSetSaved={(kind) => {
                      savingFromSearchRef.current = true;
                      setSaveAs(kind);
                    }}
                    initialQuery={initialQuery}
                    onClose={closeSearch}
                    onPick={search === 'origin' ? handlePickOrigin : handlePickDestination}
                    onPickCurrentLocation={search === 'origin' ? handlePickCurrentLocation : undefined}
                    onPickOnMap={search === 'destination' ? openMapPick : undefined}
                    autoFocus
                  />
                </View>
              </View>
            )}
          </SlideSwap>
        </View>

        {hasMediaSection && (
          <View style={{ flexShrink: 0 }}>
            <CallSection
              status={callStatus}
              washRadius={radius.xl}
              renderCall={(view) => <CallCard view={view} inMediaSlot />}
              media={
                <MediaCard
                  focus={focus}
                  playing={playing}
                  onTogglePlay={togglePlayback}
                  onPrevious={() => skipTrack('previous')}
                  onNext={() => skipTrack('next')}
                />
              }
            />
          </View>
        )}
      </View>
    </AppShell>
  );
}
