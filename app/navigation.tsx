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
import { getCurrentLocation, watchLocation } from '../src/services/location';
import {
  distanceMeters,
  fetchRoute,
  formatDistance,
  formatDuration,
  formatEta,
  formatSpeed,
  type PlaceResult,
} from '../src/services/routing';
import { useAppStore } from '../src/store/appStore';
import { useNavigationStore } from '../src/store/navigationStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const BASE_ORDER = ['recenter', 'voice', 'stop', 'prev', 'play', 'next', 'ask-ai', 'more'];
const APPS_ORDER = [
  'recenter', 'voice', 'stop',
  'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings',
  'ask-ai', 'more',
];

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
  const [appsOpen, setAppsOpen] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);

  const destinationLat = Number(params.lat ?? savedDestinationLat ?? '');
  const destinationLon = Number(params.lon ?? savedDestinationLon ?? '');
  const hasDestinationCoords = Number.isFinite(destinationLat) && Number.isFinite(destinationLon);
  const destination = destinationName ?? params.destination ?? 'Destination';

  const destinationPlace = useMemo<PlaceResult | null>(
    () => (hasDestinationCoords
      ? { id: 'destination', name: destination, subtitle: destinationSubtitle ?? 'Selected destination', coordinate: { latitude: destinationLat, longitude: destinationLon } }
      : null),
    [destination, destinationLat, destinationLon, destinationSubtitle, hasDestinationCoords],
  );

  useEffect(() => {
    getCurrentLocation().then(setCurrent).catch((e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
    const stop = watchLocation(setCurrent, (e) => setError(e instanceof Error ? e.message : 'Location unavailable'));
    return stop;
  }, [setCurrent, setError]);

  const routedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!current || !destinationPlace) return;
    const key = `${destinationLat},${destinationLon}`;
    if (routedFor.current === key) return;
    routedFor.current = key;
    let cancelled = false;
    setLoading(true);
    fetchRoute(current, destinationPlace)
      .then((plan) => { if (!cancelled) setRoute(plan); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Route failed'); });
    return () => { cancelled = true; };
  }, [current, destinationLat, destinationLon, destinationPlace, setError, setLoading, setRoute]);

  const nextStep = useMemo(() => {
    if (!route || !current) return null;
    let nearestIndex = 0;
    let nearest = Infinity;
    route.steps.forEach((step, index) => {
      const d = distanceMeters(current, step.location);
      if (d < nearest) {
        nearest = d;
        nearestIndex = index;
      }
    });
    return route.steps[nearestIndex] ?? null;
  }, [current, route]);

  const progress = useMemo(() => {
    if (!route || !current || route.coordinates.length < 2) return null;
    let nearestIndex = 0;
    let nearest = Infinity;
    route.coordinates.forEach((point, index) => {
      const d = distanceMeters(current, point);
      if (d < nearest) {
        nearest = d;
        nearestIndex = index;
      }
    });
    let meters = 0;
    for (let i = nearestIndex; i < route.coordinates.length - 1; i += 1) {
      meters += distanceMeters(route.coordinates[i], route.coordinates[i + 1]);
    }
    const ratio = route.distanceMeters > 0 ? Math.min(1, meters / route.distanceMeters) : 0;
    return { meters, seconds: route.durationSeconds * ratio };
  }, [current, route]);

  const totalDistance = progress?.meters ?? route?.distanceMeters ?? 0;
  const totalDuration = progress?.seconds ?? route?.durationSeconds ?? 0;
  const speed = formatSpeed(current?.speed, units);

  const stopNavigation = useCallback(() => {
    clearDestination();
    useNavigationStore.getState().clear();
    router.back();
  }, [clearDestination, router]);

  const focus = useFocusScope({
    id: 'navigation',
    priority: 0,
    order: appsOpen ? APPS_ORDER : BASE_ORDER,
    initial: 'recenter',
    onEnter: (id) => {
      switch (id) {
        case 'recenter': setFollow(true); return;
        case 'voice': setVoiceOn((v) => !v); return;
        case 'stop': stopNavigation(); return;
        case 'prev': return;
        case 'play': setPlaying((v) => !v); return;
        case 'next': return;
        case 'ask-ai': setShowAi((v) => !v); return;
        case 'more': setAppsOpen((v) => !v); return;
        case 'apps-home': router.push('/'); return;
        case 'apps-alex': setShowAi(true); return;
        case 'apps-coffee': router.push('/'); return;
        case 'apps-podcasts': setPlaying((v) => !v); return;
        case 'apps-settings': router.push('/settings'); return;
      }
    },
    onBack: () => {
      if (appsOpen) {
        setAppsOpen(false);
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
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={label}
      radius={radius.full}
      style={{
        width: 40,
        height: 40,
        borderRadius: radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceContainerLow,
        borderColor: colors.outlineVariant,
      }}
    >
      <MaterialIcons name={icon} size={20} color={color} />
    </Focusable>
  );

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
            active
            current={current}
            destination={destinationPlace?.coordinate ?? null}
            route={route?.coordinates ?? []}
            follow={follow}
            onUserPan={() => setFollow(false)}
          />

          <View style={{ position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, zIndex: 10 }}>
            <NavBanner step={nextStep} destination={destination} units={units} />
          </View>

          <View style={{ position: 'absolute', right: spacing.sm, bottom: 64, zIndex: 10, gap: spacing.xs }}>
            {roundControl('recenter', 'my-location', colors.primary, () => {
              getCurrentLocation().then(setCurrent).catch(() => undefined);
              setFollow(true);
            }, 'Recenter navigation')}
            {roundControl('voice', voiceOn ? 'volume-up' : 'volume-off', voiceOn ? colors.onSurface : colors.outline, () => setVoiceOn((v) => !v), 'Voice guidance')}
          </View>

          <View
            style={{
              position: 'absolute',
              left: spacing.sm,
              right: spacing.sm,
              bottom: spacing.sm,
              zIndex: 10,
              borderRadius: radius.full,
              backgroundColor: colors.surfaceContainerLow,
              borderWidth: 1,
              borderColor: colors.outlineVariant,
              paddingLeft: spacing.xs,
              paddingRight: spacing.md,
              paddingVertical: spacing.xs,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.sm,
            }}
          >
            <Focusable
              id="stop"
              focus={focus}
              onPress={stopNavigation}
              radius={radius.full}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
                borderRadius: radius.full,
                backgroundColor: colors.errorContainer,
                borderColor: colors.errorContainer,
              }}
            >
              <MaterialIcons name="close" size={18} color={colors.onErrorContainer} />
              <Text style={[type.labelSm, { color: colors.onErrorContainer }]}>Stop</Text>
            </Focusable>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minWidth: 0 }}>
              <Text style={[type.monoSml, { color: colors.secondary }]}>
                {loading ? '...' : totalDuration ? formatDuration(totalDuration) : '—'}
              </Text>
              <Text style={{ color: colors.outline }}>•</Text>
              <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>{formatDistance(totalDistance, units)}</Text>
              <Text style={{ color: colors.outline }}>•</Text>
              <Text style={[type.monoSml, { color: colors.onSurface }]}>{formatEta(totalDuration)}</Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, paddingLeft: spacing.sm, borderLeftWidth: 1, borderLeftColor: colors.outlineVariant }}>
              <Text style={[type.monoMd, { color: colors.onSurface }]}>{speed}</Text>
              <Text style={[type.labelSm, { color: colors.outline }]}>{units === 'US' ? 'MPH' : 'KM/H'}</Text>
            </View>
          </View>

          {!!error && (
            <View style={{ position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: 120, zIndex: 10, borderRadius: radius.md, backgroundColor: colors.errorContainer, padding: spacing.sm }}>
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
              variant="full"
              playing={playing}
              onTogglePlay={() => setPlaying((v) => !v)}
            />
          )}
        </View>
      </View>
    </AppShell>
  );
}
