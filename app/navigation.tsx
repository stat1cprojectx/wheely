import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Text, View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { AppsView } from '../src/components/AppsView';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { Dock } from '../src/components/Dock';
import { Focusable } from '../src/components/Focusable';
import { MapSurface } from '../src/components/MapSurface';
import { MediaCard } from '../src/components/MediaCard';
import { NavBanner } from '../src/components/NavBanner';
import { useFocusScope } from '../src/input/useFocusScope';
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
  projectRoute,
  reverseGeocodePoint,
  snapToNearestRoad,
  type PlaceResult,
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
const COMPLETE_ORDER = ['ive-arrived', 'search-again', 'ask-ai', 'more'];
const PICK_ORDER = ['pick-confirm', 'pick-again', 'pick-cancel', 'pick-recenter', 'pick-north'];
const APPS_ORDER_PREVIEW = ['start', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];
const APPS_ORDER_ACTIVE = ['exit', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];
const APPS_ORDER_COMPLETE = ['ive-arrived', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];

const SIM_TICK_MS = 120;
const TURN_ADVANCE_METERS = 30;
const ARRIVAL_METERS = 15;
const ROUTE_HEADING_MAX_DISTANCE = 25;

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
    lat?: string;
    lon?: string;
    routeLat?: string;
    routeLon?: string;
  }>();
  const { colors } = useTheme();
  const units = useAppStore((s) => s.units);
  const setDestination = useAppStore((s) => s.setDestination);
  const destinationName = useAppStore((s) => s.destination);
  const destinationSubtitle = useAppStore((s) => s.destinationSubtitle);
  const savedDestinationLat = useAppStore((s) => s.destinationLatitude);
  const savedDestinationLon = useAppStore((s) => s.destinationLongitude);
  const homePlace = useAppStore((s) => s.homePlace);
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
  const [search, setSearch] = useState<SearchKind | null>(null);
  const [mapPickMode, setMapPickMode] = useState(false);
  const [northLocked, setNorthLocked] = useState(false);
  const [pendingPin, setPendingPin] = useState<LatLng | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [snapping, setSnapping] = useState(false);
  const [smoothedSpeed, setSmoothedSpeed] = useState<number | null>(null);
  const [mapRouteTarget, setMapRouteTarget] = useState<LatLng | null>(() => {
    const rlat = parseCoord(params.routeLat);
    const rlon = parseCoord(params.routeLon);
    return Number.isFinite(rlat) && Number.isFinite(rlon)
      ? { latitude: rlat, longitude: rlon }
      : null;
  });
  const [origin, setOrigin] = useState<{ coordinate: LatLng; name: string } | null>(null);
  // Latch the first known start so live GPS updates don't repeatedly refetch routes.
  const [routeOrigin, setRouteOrigin] = useState<LatLng | null>(null);
  const [selectedDestination, setSelectedDestination] = useState<PlaceResult | null>(null);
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
  const routedFor = useRef<string | null>(null);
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
  phaseRef.current = phase;
  appsOpenRef.current = appsOpen;
  searchRef.current = search;
  mapPickModeRef.current = mapPickMode;

  const destinationPlace = useMemo<PlaceResult | null>(() => {
    const lat = selectedDestination?.coordinate.latitude ?? parseCoord(params.lat ?? savedDestinationLat);
    const lon = selectedDestination?.coordinate.longitude ?? parseCoord(params.lon ?? savedDestinationLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      id: selectedDestination?.id ?? 'destination',
      name: selectedDestination?.name ?? destinationName ?? params.destination ?? 'Destination',
      subtitle: selectedDestination?.subtitle ?? destinationSubtitle ?? 'Selected destination',
      coordinate: { latitude: lat, longitude: lon },
    };
  }, [destinationName, destinationSubtitle, params.destination, params.lat, params.lon, savedDestinationLat, savedDestinationLon, selectedDestination]);
  const destination = destinationPlace?.name ?? 'Destination';
  // Free-form map pins route to the nearest drivable road; searched places route
  // directly to their own coordinate.
  const routeDestination = destinationPlace
    ? mapRouteTarget ?? destinationPlace.coordinate
    : null;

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
  useEffect(() => {
    if (!desiredOrigin || !destinationPlace || !routeDestination || arrivalRef.current) return;
    const key = `${desiredOrigin.latitude.toFixed(5)},${desiredOrigin.longitude.toFixed(5)}->${routeDestination.latitude.toFixed(6)},${routeDestination.longitude.toFixed(6)}`;
    if (routedFor.current === key) return;
    routedFor.current = key;
    setLoading(true);
    fetchRoute(desiredOrigin, { ...destinationPlace, coordinate: routeDestination })
      .then(setRoute)
      .catch((e) => {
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

  // OSRM step coordinates are the source of truth: when GPS/simulation comes
  // within the advance radius of the upcoming maneuver, move the banner on.
  useEffect(() => {
    if (!route || !current) return;
    const step = route.steps[activeStepIndex];
    if (!step) return;
    if (
      distanceMeters(current, step.location) < TURN_ADVANCE_METERS &&
      activeStepIndex < route.steps.length - 1
    ) {
      setActiveStepIndex((index) => index + 1);
    }
  }, [activeStepIndex, current, route]);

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
    () => (route && current ? projectRoute(current, route.coordinates) : null),
    [current, route],
  );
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
  // Live riding uses the real GPS position/course for the blue arrow; Simulate
  // Ride follows the OSRM geometry instead. Route projection still drives ETA,
  // progress, and arrival in both cases.
  const mapRider = !simulating && !finished ? (current ?? riderPoint) : riderPoint;
  const mapHeading = !simulating && gpsHeading != null ? gpsHeading : riderHeading;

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
    setSearch(kind);
  }, []);

  const handlePickDestination = useCallback(
    (place: PlaceResult) => {
      // Changing the end during/after a ride starts the new route from where
      // the rider actually is; the old traveled history is discarded.
      if (projection && projection.distanceFromStart > ARRIVAL_METERS && riderPoint) {
        setOrigin({ coordinate: riderPoint, name: 'Current location' });
      }
      arrivalRef.current = false;
      setFinished(false);
      setResumeDistance(null);
      setSelectedDestination(place);
      setMapRouteTarget(place.routeCoordinate ?? null);
      setDestination(place.name, place.subtitle, place.coordinate);
      setSearch(null);
      setMapPickMode(false);
      setPendingPin(null);
      setPhase('preview');
      setFollow(false);
      setSimulating(false);
      setError(null);
    },
    [projection, riderPoint, setDestination, setError, setFollow],
  );

  const openMapPick = useCallback(() => {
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
    setMapPickMode(false);
    setPendingPin(null);
    setPickError(null);
    setNorthLocked(false);
    setFollow(false);
    setSearch('destination');
  }, [setFollow]);

  const confirmMapPin = useCallback(async () => {
    if (!pendingPin || snapping) return;
    setSnapping(true);
    setPickError(null);
    try {
      const [snapped, reverse] = await Promise.all([
        snapToNearestRoad(pendingPin),
        reverseGeocodePoint(pendingPin),
      ]);
      handlePickDestination({
        id: 'map-pin',
        name: reverse?.name ?? 'Selected on map',
        subtitle: reverse?.subtitle ?? `${pendingPin.latitude.toFixed(5)}, ${pendingPin.longitude.toFixed(5)}`,
        coordinate: pendingPin,
        routeCoordinate: snapped,
      });
    } catch (e) {
      setPickError(e instanceof Error ? e.message : 'Could not find a road near that point');
    } finally {
      setSnapping(false);
    }
  }, [handlePickDestination, pendingPin, snapping]);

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
    simDistanceRef.current = resumeDistance ?? 0;
    setResumeDistance(null);
    setPhase('active');
    setFollow(true);
    setActiveStepIndex(route && route.steps.length > 1 ? 1 : 0);
  }, [finished, openSearch, resumeDistance, route, setFollow]);

  // Back/EXIT during a ride pauses on the From/To preview, keeping the gray/blue
  // progress split so START resumes the remaining route.
  const pauseNavigation = useCallback(() => {
    setSimulating(false);
    setResumeDistance(projection?.distanceFromStart ?? simDistanceRef.current);
    setPhase('preview');
    setFollow(false);
  }, [projection, setFollow]);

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
      setSearch(null);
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
  }, [cancelMapPick, pauseNavigation, setFollow]);

  const stopNavigation = useCallback(() => {
    allowSystemBackRef.current = true;
    setSimulating(false);
    clearDestination();
    setSelectedDestination(null);
    setOrigin(null);
    setFinished(false);
    useNavigationStore.getState().clear();
    router.back();
  }, [clearDestination, router]);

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
  // destination pin, the road position, and the two follow-up actions.
  useEffect(() => {
    if (phase !== 'active' || !projection || arrivalRef.current) return;
    if (projection.remainingMeters > ARRIVAL_METERS) return;
    arrivalRef.current = true;
    setSimulating(false);
    setFinished(true);
    setResumeDistance(null);
    setPhase('complete');
    setFollow(false);
    applyLocation({ ...projection.point, speed: 0, heading: projection.bearing });
  }, [applyLocation, phase, projection, setFollow]);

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
  const order = mapPickMode
    ? pickOrder
    : appsOpen
      ? (phase === 'active' ? APPS_ORDER_ACTIVE : complete ? APPS_ORDER_COMPLETE : APPS_ORDER_PREVIEW)
      : isPreview
        ? PREVIEW_ORDER
        : complete
          ? COMPLETE_ORDER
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
            : follow
              ? 'exit'
              : 'recenter',
    onEnter: (id) => {
      switch (id) {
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
      footer={search || mapPickMode ? null : <Dock focus={focus} onAskAi={() => setShowAi((v) => !v)} onMore={() => setAppsOpen((v) => !v)} moreActive={appsOpen} />}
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
            onLongPress={
              mapPickMode
                ? (coord) => {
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
                    : 'Long press anywhere on the map to drop a pin'}
                </Text>
              </View>

              <View style={{ gap: spacing.xs }}>
                {!!pickError && <Text style={[type.bodySm, { color: colors.error }]}>{pickError}</Text>}
                <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                  {pendingPin && (
                    <Focusable
                      id="pick-confirm"
                      focus={focus}
                      onPress={() => void confirmMapPin()}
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
                      {snapping && <ActivityIndicator size="small" color={colors.onPrimaryContainer} />}
                      <Text style={[type.labelLg, { color: colors.onPrimaryContainer }]}>
                        {snapping ? 'Finding road…' : 'USE THIS DESTINATION'}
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
          ) : isPreview ? (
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
                  gap: spacing.xs,
                }}
              >
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <View style={{ width: 16, alignItems: 'center', paddingVertical: 14, gap: 4 }}>
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.success }} />
                    <View style={{ flex: 1, width: 2, backgroundColor: colors.outlineVariant }} />
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.error }} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
                    <Focusable
                      id="change-origin"
                      focus={focus}
                      onPress={() => openSearch('origin')}
                      accessibilityLabel="Change starting point"
                      radius={radius.md}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46 }}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>FROM</Text>
                        <Text style={[type.bodyMd, { color: colors.onSurface }]} numberOfLines={1}>
                          {origin?.name ?? 'Current location'}
                        </Text>
                      </View>
                      <MaterialIcons name="edit" size={18} color={colors.onSurfaceVariant} />
                    </Focusable>
                    <View style={{ height: 1, backgroundColor: colors.outlineVariant }} />
                    <Focusable
                      id="change-destination"
                      focus={focus}
                      onPress={() => openSearch('destination')}
                      accessibilityLabel="Change destination"
                      radius={radius.md}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46 }}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>TO</Text>
                        <Text style={[type.bodyMd, { color: colors.onSurface }]} numberOfLines={1}>{destination}</Text>
                      </View>
                      <MaterialIcons name="edit" size={18} color={colors.onSurfaceVariant} />
                    </Focusable>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.outlineVariant, paddingTop: spacing.xs }}>
                  <Text style={[type.monoMd, { color: colors.secondary }]}>
                    {loading ? '...' : formatDuration(previewDuration)}
                  </Text>
                  <Text style={{ color: colors.outline }}>•</Text>
                  <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
                    {formatDistance(previewDistance, units)}
                  </Text>
                  {finished && (
                    <>
                      <Text style={{ color: colors.outline }}>•</Text>
                      <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>Route complete</Text>
                    </>
                  )}
                </View>
                {!finished && coveredDistance > ARRIVAL_METERS && (
                  <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
                    {formatDistance(coveredDistance, units)} covered • {formatDistance(activeDistance, units)} left
                  </Text>
                )}
                {lastMileGap > 5 && (
                  <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
                    Route ends at nearest road • {formatDistance(lastMileGap, units)} to pin
                  </Text>
                )}
              </View>

              <View style={{ position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm, zIndex: 10 }}>
                <Focusable
                  id="start"
                  focus={focus}
                  onPress={finished ? () => openSearch('destination') : startNavigation}
                  accessibilityLabel={finished ? 'Search for another destination' : 'Start navigation'}
                  radius={radius.lg}
                  style={{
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
                  <MaterialIcons name={finished ? 'search' : 'play-arrow'} size={30} color={colors.onSuccess} />
                  <Text style={[type.headlineMd, { color: colors.onSuccess }]}>
                    {finished ? 'SEARCH AGAIN' : coveredDistance > ARRIVAL_METERS ? 'RESUME' : 'START'}
                  </Text>
                </Focusable>
              </View>
            </>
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
              <View style={{ position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, zIndex: 10 }}>
                <NavBanner
                  step={nextStep}
                  distanceToTurn={distanceToTurn}
                  destination={destination}
                  units={units}
                />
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
                    top: 96,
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
                top: isPreview ? 188 : 96,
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
              onClose={() => setSearch(null)}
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
