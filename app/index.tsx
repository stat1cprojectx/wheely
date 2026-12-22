import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Text, View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { AppsView } from '../src/components/AppsView';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { Dock } from '../src/components/Dock';
import { Focusable } from '../src/components/Focusable';
import { MapSurface } from '../src/components/MapSurface';
import { MediaCard } from '../src/components/MediaCard';
import { QuickActions } from '../src/components/QuickActions';
import { useFocusScope } from '../src/input/useFocusScope';
import { getCurrentLocation, isMeaningfulHeading, watchHeading, watchLocation } from '../src/services/location';
import { bearingBetween, reverseGeocodePoint, snapToNearestRoad } from '../src/services/routing';
import type { PlaceResult } from '../src/services/routing';
import { useAppStore } from '../src/store/appStore';
import { useNavigationStore } from '../src/store/navigationStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const PICK_ORDER = ['pick-confirm', 'pick-again', 'pick-cancel', 'recenter', 'pick-north'];
const BASE_ORDER = ['recenter', 'where-to', 'home', 'work', 'call', 'play', 'ask-ai', 'more'];
const APPS_ORDER = [
  'recenter', 'where-to', 'home', 'work',
  'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings',
  'ask-ai', 'more',
];

export default function LandingScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const setDestination = useAppStore((s) => s.setDestination);
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const saveHomePlace = useAppStore((s) => s.saveHomePlace);
  const saveWorkPlace = useAppStore((s) => s.saveWorkPlace);
  const current = useNavigationStore((s) => s.current);
  const setCurrent = useNavigationStore((s) => s.setCurrent);
  const [showDestination, setShowDestination] = useState(false);
  const [mapPickMode, setMapPickMode] = useState(false);
  const [pendingPin, setPendingPin] = useState<{ latitude: number; longitude: number } | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [snapping, setSnapping] = useState(false);
  const [destinationQuery, setDestinationQuery] = useState('');
  const [saveAs, setSaveAs] = useState<'home' | 'work' | null>(null);
  const [showAi, setShowAi] = useState(false);
  const [showCall, setShowCall] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [heading, setHeading] = useState(0);
  const [recenterToken, setRecenterToken] = useState(0);
  const [pickFollow, setPickFollow] = useState(true);
  const [northLocked, setNorthLocked] = useState(false);
  const lastCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    getCurrentLocation()
      .then((coord) => {
        lastCoordRef.current = coord;
        setCurrent(coord);
        if (isMeaningfulHeading(coord.heading)) setHeading(coord.heading);
        setLocationError(null);
      })
      .catch((error) => {
        setLocationError(error instanceof Error ? error.message : 'Location unavailable');
      });
    const stop = watchLocation((coord) => {
      const prev = lastCoordRef.current;
      const moved = prev ? bearingBetween(prev, coord) : null;
      lastCoordRef.current = coord;
      if (isMeaningfulHeading(coord.heading) && (coord.speed ?? 0) > 1) setHeading(coord.heading);
      else if (moved != null && (coord.speed ?? 0) > 1) setHeading(moved);
      setCurrent(coord);
    }, () => undefined);
    return stop;
  }, [setCurrent]);

  // Compass fallback keeps the map aligned to phone direction when GPS course is unavailable.
  useEffect(() => watchHeading((next) => {
    const speed = useNavigationStore.getState().current?.speed ?? 0;
    if (speed <= 1) setHeading(next);
  }), []);

  const goToPlace = (place: PlaceResult, rememberAs?: 'home' | 'work') => {
    setDestination(place.name, place.subtitle, place.coordinate);
    if (rememberAs === 'home') {
      saveHomePlace({ id: place.id, label: 'Home', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
    }
    if (rememberAs === 'work') {
      saveWorkPlace({ id: place.id, label: 'Work', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
    }
    setShowDestination(false);
    setMapPickMode(false);
    setSaveAs(null);
    router.push({
      pathname: '/navigation',
      params: {
        destination: place.name,
        lat: String(place.coordinate.latitude),
        lon: String(place.coordinate.longitude),
        ...(place.routeCoordinate
          ? { routeLat: String(place.routeCoordinate.latitude), routeLon: String(place.routeCoordinate.longitude) }
          : {}),
      },
    });
  };

  const recenterMap = () => {
    setNorthLocked(false);
    setPickFollow(true);
    setRecenterToken((token) => token + 1);
    getCurrentLocation()
      .then(setCurrent)
      .catch((error) => setLocationError(error instanceof Error ? error.message : 'Location unavailable'));
  };

  const lockNorth = () => {
    setNorthLocked(true);
    setPickFollow(true);
    setRecenterToken((token) => token + 1);
  };

  const openMapPick = () => {
    setShowDestination(false);
    setSaveAs(null);
    setPendingPin(null);
    setPickError(null);
    setNorthLocked(false);
    setPickFollow(true);
    setRecenterToken((token) => token + 1);
    setMapPickMode(true);
  };

  const cancelMapPick = () => {
    setMapPickMode(false);
    setPendingPin(null);
    setPickError(null);
    setNorthLocked(false);
    setShowDestination(true);
  };

  const confirmMapPin = async () => {
    if (!pendingPin || snapping) return;
    setSnapping(true);
    setPickError(null);
    try {
      const [snapped, reverse] = await Promise.all([
        snapToNearestRoad(pendingPin),
        reverseGeocodePoint(pendingPin),
      ]);
      goToPlace({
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
  };

  const startSaved = (kind: 'home' | 'work') => {
    const place = kind === 'home' ? homePlace : workPlace;
    if (!place) {
      setDestinationQuery('');
      setSaveAs(kind);
      setShowDestination(true);
      return;
    }
    goToPlace({ id: place.id, name: place.name, subtitle: place.subtitle ?? kind, coordinate: { latitude: place.latitude, longitude: place.longitude } });
  };

  const pickOrder = pendingPin ? PICK_ORDER : ['pick-cancel', 'recenter', 'pick-north'];

  const focus = useFocusScope({
    id: 'landing',
    priority: 0,
    order: mapPickMode ? pickOrder : showDestination ? [] : appsOpen ? APPS_ORDER : BASE_ORDER,
    initial: mapPickMode ? (pendingPin ? 'pick-confirm' : 'pick-cancel') : 'where-to',
    onEnter: (id) => {
      switch (id) {
        case 'pick-confirm': void confirmMapPin(); return;
        case 'pick-again': setPendingPin(null); setPickError(null); return;
        case 'pick-cancel': cancelMapPick(); return;
        case 'recenter': recenterMap(); return;
        case 'pick-north': lockNorth(); return;
        case 'where-to': setSaveAs(null); setDestinationQuery(''); setShowDestination(true); return;
        case 'home': startSaved('home'); return;
        case 'work': startSaved('work'); return;
        case 'call': setShowCall(true); return;
        case 'play': setPlaying((v) => !v); return;
        case 'ask-ai': setShowAi((v) => !v); return;
        case 'more': setAppsOpen((v) => !v); return;
        case 'apps-home': startSaved('home'); return;
        case 'apps-alex': setShowCall(true); return;
        case 'apps-coffee': setSaveAs(null); setDestinationQuery('coffee'); setShowDestination(true); return;
        case 'apps-podcasts': setPlaying((v) => !v); return;
        case 'apps-settings': router.push('/settings'); return;
      }
    },
    onBack: () => {
      if (mapPickMode) {
        cancelMapPick();
        return true;
      }
      if (appsOpen) setAppsOpen(false);
      return true;
    },
  });

  return (
    <AppShell
      footer={
        showDestination || mapPickMode ? undefined : (
          <Dock focus={focus} onAskAi={() => setShowAi((v) => !v)} onMore={() => setAppsOpen((v) => !v)} moreActive={appsOpen} />
        )
      }
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'column', gap: spacing.sm }}>

        <View
          style={{
            flex: 1,
            minHeight: 170,
            borderRadius: radius.xl,
            overflow: 'hidden',
            backgroundColor: colors.surfaceContainerLowest,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
          }}
        >
          <View
            style={{
              flex: 1,
              opacity: showDestination ? 0 : 1,
              pointerEvents: showDestination ? 'none' : 'auto',
            }}
          >
            <MapSurface
              mode="idle"
              current={current}
              follow={mapPickMode ? pickFollow : true}
              heading={heading}
              recenterToken={recenterToken}
              pendingPin={mapPickMode ? pendingPin : null}
              onLongPress={
                mapPickMode
                  ? (coord) => {
                      setPendingPin(coord);
                      setPickError(null);
                      focus.focus('pick-confirm');
                    }
                  : undefined
              }
              allowRotation={mapPickMode}
              northLocked={mapPickMode && northLocked}
              onUserGesture={mapPickMode ? () => setPickFollow(false) : undefined}
              onRotationGesture={
                mapPickMode && northLocked
                  ? () => {
                      setNorthLocked(false);
                      setPickFollow(false);
                    }
                  : undefined
              }
            />
            {mapPickMode && (
              <View style={{ position: 'absolute', right: spacing.sm, bottom: 166, zIndex: 25 }}>
                <Focusable
                  id="pick-north"
                  focus={focus}
                  onPress={lockNorth}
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
            )}
            <View
              style={{
                position: 'absolute',
                right: spacing.sm,
                bottom: mapPickMode ? 112 : spacing.sm,
                zIndex: 25,
              }}
            >
              <Focusable
                id="recenter"
                focus={focus}
                onPress={recenterMap}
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

            {!!locationError && !mapPickMode && (
              <View style={{ position: 'absolute', left: spacing.sm, bottom: spacing.sm, right: 60, backgroundColor: colors.surfaceContainerLow, borderRadius: radius.md, padding: spacing.sm, borderWidth: 1, borderColor: colors.outlineVariant }}>
                <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={2}>{locationError}</Text>
              </View>
            )}
          </View>

          {mapPickMode && (
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 20, justifyContent: 'space-between', padding: spacing.sm, pointerEvents: 'box-none' }}>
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
            </View>
          )}

          {showDestination && (
            <DestinationOverlay
              onClose={() => {
                Keyboard.dismiss();
                setShowDestination(false);
                setSaveAs(null);
              }}
              onPick={(place) => goToPlace(place, saveAs ?? undefined)}
              onPickOnMap={openMapPick}
              saveAs={saveAs}
              initialQuery={destinationQuery}
              autoFocus
            />
          )}
          {showAi && (
            <AiOverlay
              onClose={() => setShowAi(false)}
              prompt="Ask for coffee, traffic, or messages"
            />
          )}
          {showCall && (
            <AiOverlay
              scopeId="call-overlay"
              closeId="call-end"
              closeLabel="End call"
              title="Calling Alex…"
              prompt="Intercom • Hands-free"
              icon="call"
              accent={colors.success}
              onClose={() => setShowCall(false)}
            />
          )}
        </View>

        {!showDestination && !mapPickMode && (
          <QuickActions
            focus={focus}
            onWhereTo={() => { setSaveAs(null); setDestinationQuery(''); setShowDestination(true); }}
            onHome={() => startSaved('home')}
            onWork={() => startSaved('work')}
            onCall={() => setShowCall(true)}
            homeLabel={homePlace?.name ?? 'Set Home'}
            workLabel={workPlace?.name ?? 'Set Work'}
          />
        )}

        {!showDestination && !mapPickMode && (
          <View style={{ flexShrink: 0 }}>
            {appsOpen ? (
              <AppsView
                focus={focus}
                onHome={() => startSaved('home')}
                onAlex={() => setShowCall(true)}
                onCoffee={() => { setSaveAs(null); setDestinationQuery('coffee'); setShowDestination(true); }}
                onPodcasts={() => setPlaying((v) => !v)}
                onSettings={() => router.push('/settings')}
                homeSubtitle={homePlace?.subtitle ?? 'Tap to set'}
              />
            ) : (
              <MediaCard focus={focus} playing={playing} onTogglePlay={() => setPlaying((v) => !v)} />
            )}
          </View>
        )}

      </View>
    </AppShell>
  );
}
