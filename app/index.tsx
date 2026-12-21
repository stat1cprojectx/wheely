import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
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
import { getCurrentLocation, watchLocation } from '../src/services/location';
import type { PlaceResult } from '../src/services/routing';
import { useAppStore } from '../src/store/appStore';
import { useNavigationStore } from '../src/store/navigationStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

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
  const [destinationQuery, setDestinationQuery] = useState('');
  const [saveAs, setSaveAs] = useState<'home' | 'work' | null>(null);
  const [showAi, setShowAi] = useState(false);
  const [showCall, setShowCall] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    getCurrentLocation()
      .then((coord) => {
        setCurrent(coord);
        setLocationError(null);
      })
      .catch((error) => {
        setLocationError(error instanceof Error ? error.message : 'Location unavailable');
      });
    const stop = watchLocation(setCurrent, () => undefined);
    return stop;
  }, [setCurrent]);

  const goToPlace = (place: PlaceResult, rememberAs?: 'home' | 'work') => {
    setDestination(place.name, place.subtitle, place.coordinate);
    if (rememberAs === 'home') {
      saveHomePlace({ id: place.id, label: 'Home', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
    }
    if (rememberAs === 'work') {
      saveWorkPlace({ id: place.id, label: 'Work', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
    }
    setShowDestination(false);
    setSaveAs(null);
    router.push({ pathname: '/navigation', params: { destination: place.name, lat: String(place.coordinate.latitude), lon: String(place.coordinate.longitude) } });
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

  const focus = useFocusScope({
    id: 'landing',
    priority: 0,
    order: appsOpen ? APPS_ORDER : BASE_ORDER,
    initial: 'where-to',
    onEnter: (id) => {
      switch (id) {
        case 'recenter': return;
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
      if (appsOpen) setAppsOpen(false);
      return true;
    },
  });

  return (
    <AppShell
      footer={<Dock focus={focus} onAskAi={() => setShowAi((v) => !v)} onMore={() => setAppsOpen((v) => !v)} moreActive={appsOpen} />}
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
          <MapSurface active={false} current={current} follow />
          <View style={{ position: 'absolute', right: spacing.sm, bottom: spacing.sm, zIndex: 10 }}>
            <Focusable
              id="recenter"
              focus={focus}
              onPress={() => {
                getCurrentLocation().then(setCurrent).catch((error) => setLocationError(error instanceof Error ? error.message : 'Location unavailable'));
              }}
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

          {!!locationError && (
            <View style={{ position: 'absolute', left: spacing.sm, bottom: spacing.sm, right: 60, backgroundColor: colors.surfaceContainerLow, borderRadius: radius.md, padding: spacing.sm, borderWidth: 1, borderColor: colors.outlineVariant }}>
              <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={2}>{locationError}</Text>
            </View>
          )}

          {showDestination && (
            <DestinationOverlay
              onClose={() => { setShowDestination(false); setSaveAs(null); }}
              onPick={(place) => goToPlace(place, saveAs ?? undefined)}
              saveAs={saveAs}
              initialQuery={destinationQuery}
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

        <QuickActions
          focus={focus}
          onWhereTo={() => { setSaveAs(null); setDestinationQuery(''); setShowDestination(true); }}
          onHome={() => startSaved('home')}
          onWork={() => startSaved('work')}
          onCall={() => setShowCall(true)}
          homeLabel={homePlace?.name ?? 'Set Home'}
          workLabel={workPlace?.name ?? 'Set Work'}
        />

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

      </View>
    </AppShell>
  );
}
