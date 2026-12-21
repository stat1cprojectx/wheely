import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { AppsView } from '../src/components/AppsView';
import { Dock } from '../src/components/Dock';
import { Focusable } from '../src/components/Focusable';
import { MapSurface } from '../src/components/MapSurface';
import { MediaCard } from '../src/components/MediaCard';
import { NavBanner } from '../src/components/NavBanner';
import { useFocusScope } from '../src/input/useFocusScope';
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
  type PlaceResult,
} from '../src/services/routing';
import { createRouteSampler, SIMULATION_SPEED_MPS } from '../src/services/simulation';
import { useAppStore } from '../src/store/appStore';
import { useNavigationStore } from '../src/store/navigationStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const PREVIEW_ORDER = ['start', 'play', 'ask-ai', 'more'];
const ACTIVE_ORDER = ['exit', 'voice', 'simulate', 'prev', 'play', 'next', 'ask-ai', 'more'];
const ACTIVE_UNFOLLOW_ORDER = ['recenter', 'exit', 'voice', 'simulate', 'prev', 'play', 'next', 'ask-ai', 'more'];
const ARRIVED_ORDER = ['voice', 'prev', 'play', 'next', 'ask-ai', 'more'];
const APPS_ORDER_PREVIEW = ['start', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];
const APPS_ORDER_ACTIVE = ['exit', 'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];
const APPS_ORDER_ARRIVED = ['apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings', 'ask-ai', 'more'];

const SIM_TICK_MS = 120;
const TURN_ADVANCE_METERS = 30;
const ARRIVAL_METERS = 15;
const ROUTE_HEADING_MAX_DISTANCE = 25;
const ARRIVED_DELAY_MS = 900;

function parseCoord(value: string | number | null | undefined) {
  if (value == null || value === '') return Number.NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export default function NavigationScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ destination?: string; lat?: string; lon?: string }>();
  const { colors } = useTheme();
  const units = useAppStore((s) => s.units);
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

  const [phase, setPhase] = useState<'preview' | 'active' | 'arrived'>('preview');
  const [simulating, setSimulating] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [appsOpen, setAppsOpen] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const isPreview = phase === 'preview';
  const arrived = phase === 'arrived';
  const lastCoordRef = useRef<LatLng | null>(null);
  const routedFor = useRef<string | null>(null);
  const simDistanceRef = useRef(0);
  const arrivalRef = useRef(false);

  const destinationLat = parseCoord(params.lat ?? savedDestinationLat);
  const destinationLon = parseCoord(params.lon ?? savedDestinationLon);
  const hasDestinationCoords = Number.isFinite(destinationLat) && Number.isFinite(destinationLon);
  const destination = destinationName ?? params.destination ?? 'Destination';

  const destinationPlace = useMemo<PlaceResult | null>(
    () =>
      hasDestinationCoords
        ? {
            id: 'destination',
            name: destination,
            subtitle: destinationSubtitle ?? 'Selected destination',
            coordinate: { latitude: destinationLat, longitude: destinationLon },
          }
        : null,
    [destination, destinationLat, destinationLon, destinationSubtitle, hasDestinationCoords],
  );

  const applyLocation = useCallback(
    (coord: LatLng) => {
      const previous = lastCoordRef.current;
      const heading = coord.heading ?? (previous ? bearingBetween(previous, coord) : 0);
      const next = { ...coord, heading };
      lastCoordRef.current = next;
      setCurrent(next);
    },
    [setCurrent],
  );

  // Live GPS is ignored while Simulate Ride is driving the puck.
  useEffect(() => {
    if (simulating) return;
    getCurrentLocation()
      .then(applyLocation)
      .catch((e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
    const stop = watchLocation(applyLocation, (e) =>
      setError(e instanceof Error ? e.message : 'Location unavailable'),
    );
    return stop;
  }, [applyLocation, setError, simulating]);

  useEffect(() => {
    if (!current || !destinationPlace) return;
    const key = `${destinationLat},${destinationLon}`;
    if (routedFor.current === key) return;
    routedFor.current = key;
    setLoading(true);
    fetchRoute(current, destinationPlace)
      .then(setRoute)
      .catch((e) => {
        routedFor.current = null;
        setError(e instanceof Error ? e.message : 'Route failed');
      });
  }, [current, destinationLat, destinationLon, destinationPlace, setError, setLoading, setRoute]);

  useEffect(() => {
    setActiveStepIndex(route && route.steps.length > 1 ? 1 : 0);
    simDistanceRef.current = 0;
    arrivalRef.current = false;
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

  const startNavigation = useCallback(() => {
    arrivalRef.current = false;
    setPhase('active');
    setFollow(true);
    setActiveStepIndex(route && route.steps.length > 1 ? 1 : 0);
    simDistanceRef.current = 0;
  }, [route, setFollow]);

  const stopNavigation = useCallback(() => {
    setSimulating(false);
    clearDestination();
    useNavigationStore.getState().clear();
    router.back();
  }, [clearDestination, router]);

  // Simulated or live arrival ends the ride without waiting for EXIT.
  useEffect(() => {
    if (phase !== 'active' || !projection || arrivalRef.current) return;
    if (projection.remainingMeters > ARRIVAL_METERS) return;
    arrivalRef.current = true;
    setSimulating(false);
    setPhase('arrived');
  }, [phase, projection]);

  useEffect(() => {
    if (phase !== 'arrived') return;
    const timer = setTimeout(() => stopNavigation(), ARRIVED_DELAY_MS);
    return () => clearTimeout(timer);
  }, [phase, stopNavigation]);

  const recenter = useCallback(() => {
    if (simulating && sampler) {
      applyLocation(sampler.sample(simDistanceRef.current));
    } else {
      getCurrentLocation()
        .then(applyLocation)
        .catch((e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
    }
    setFollow(true);
  }, [applyLocation, sampler, setError, setFollow, simulating]);

  const order = appsOpen
    ? (isPreview ? APPS_ORDER_PREVIEW : arrived ? APPS_ORDER_ARRIVED : APPS_ORDER_ACTIVE)
    : isPreview
      ? PREVIEW_ORDER
      : arrived
        ? ARRIVED_ORDER
        : follow
          ? ACTIVE_ORDER
          : ACTIVE_UNFOLLOW_ORDER;

  const focus = useFocusScope({
    id: 'navigation',
    priority: 0,
    order,
    initial: appsOpen
      ? (isPreview ? 'start' : 'apps-home')
      : isPreview
        ? 'start'
        : arrived
          ? 'voice'
          : follow
            ? 'exit'
            : 'recenter',
    onEnter: (id) => {
      switch (id) {
        case 'start':
          startNavigation();
          return;
        case 'exit':
          stopNavigation();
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
      if (appsOpen) {
        setAppsOpen(false);
        return true;
      }
      if (phase === 'preview') {
        router.back();
        return true;
      }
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

  return (
    <AppShell
      footer={<Dock focus={focus} onAskAi={() => setShowAi((v) => !v)} onMore={() => setAppsOpen((v) => !v)} moreActive={appsOpen} />}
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
            mode={isPreview ? 'preview' : 'active'}
            current={current}
            destination={destinationPlace?.coordinate ?? null}
            route={route?.coordinates ?? []}
            traveledRoute={isPreview ? [] : projection?.traveled ?? []}
            remainingRoute={isPreview ? [] : projection?.remaining ?? []}
            follow={follow}
            heading={riderHeading}
            cameraDuration={simulating ? 220 : 900}
            onUserGesture={() => {
              if (!isPreview) setFollow(false);
            }}
          />

          {isPreview ? (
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
                <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>Route to</Text>
                <Text style={[type.titleLg, { color: colors.onSurface }]} numberOfLines={1}>{destination}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
                  <Text style={[type.monoMd, { color: colors.secondary }]}>
                    {loading ? '...' : formatDuration(route?.durationSeconds ?? 0)}
                  </Text>
                  <Text style={{ color: colors.outline }}>•</Text>
                  <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
                    {formatDistance(route?.distanceMeters ?? 0, units)}
                  </Text>
                </View>
              </View>

              <View style={{ position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm, zIndex: 10 }}>
                <Focusable
                  id="start"
                  focus={focus}
                  onPress={startNavigation}
                  accessibilityLabel="Start navigation"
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
                  <MaterialIcons name="play-arrow" size={30} color={colors.onSuccess} />
                  <Text style={[type.headlineMd, { color: colors.onSuccess }]}>START</Text>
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
                {!arrived && roundControl(
                  'simulate',
                  simulating ? 'stop' : 'directions-bike',
                  simulating ? colors.onSecondary : colors.primary,
                  () => setSimulating((v) => !v),
                  simulating ? 'Stop ride simulation' : 'Simulate ride',
                  simulating,
                )}
              </View>

              {!follow && !arrived && (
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
                {arrived ? (
                  <View
                    style={{
                      minHeight: 56,
                      borderRadius: radius.lg,
                      backgroundColor: colors.success,
                      borderColor: colors.success,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: spacing.sm,
                    }}
                  >
                    <MaterialIcons name="check-circle" size={24} color={colors.onSuccess} />
                    <Text style={[type.titleMd, { color: colors.onSuccess }]}>Arrived</Text>
                  </View>
                ) : (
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
                      onPress={stopNavigation}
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
                )}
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
                top: isPreview ? 116 : 96,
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

          {showAi && (
            <AiOverlay
              onClose={() => setShowAi(false)}
              prompt="Ask for coffee, traffic, or messages"
            />
          )}
        </View>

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
              variant={isPreview ? 'compact' : 'active'}
              playing={playing}
              onTogglePlay={() => setPlaying((v) => !v)}
            />
          )}
        </View>
      </View>
    </AppShell>
  );
}
