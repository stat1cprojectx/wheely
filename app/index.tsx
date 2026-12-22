import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { AppsView } from '../src/components/AppsView';
import { Dock } from '../src/components/Dock';
import { MediaCard } from '../src/components/MediaCard';
import { QuickActions } from '../src/components/QuickActions';
import { useFocusScope } from '../src/input/useFocusScope';
import { useAppStore } from '../src/store/appStore';
import { spacing, useTheme } from '../src/theme/tokens';

const TRACKS = [
  { title: 'Everything In Its Right Place', artist: 'Radiohead • Kid A' },
  { title: 'Midnight City', artist: "M83 • Hurry Up, We're Dreaming" },
  { title: 'Nightcall', artist: 'Kavinsky • OutRun' },
];

const BASE_ORDER = ['where-to', 'home', 'work', 'call', 'prev', 'play', 'next', 'ask-ai', 'more'];
const APPS_ORDER = [
  'where-to', 'home', 'work',
  'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings',
  'ask-ai', 'more',
];

export default function LandingScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const setDestination = useAppStore((s) => s.setDestination);
  const [showAi, setShowAi] = useState(false);
  const [showCall, setShowCall] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [trackIndex, setTrackIndex] = useState(0);
  const prevTrack = () => setTrackIndex((i) => (i - 1 + TRACKS.length) % TRACKS.length);
  const nextTrack = () => setTrackIndex((i) => (i + 1) % TRACKS.length);

  // All destination search, map picking, preview, and riding live on
  // /navigation; landing stays a clean stacked menu of shortcuts, media, and dock.
  const openSearch = (initialQuery?: string, saveAs?: 'home' | 'work') => {
    setAppsOpen(false);
    setShowAi(false);
    setShowCall(false);
    router.push({
      pathname: '/navigation',
      params: {
        openSearch: 'destination',
        ...(initialQuery ? { initialQuery } : {}),
        ...(saveAs ? { saveAs } : {}),
      },
    });
  };

  const startSaved = (kind: 'home' | 'work') => {
    const place = kind === 'home' ? homePlace : workPlace;
    if (!place) {
      openSearch(undefined, kind);
      return;
    }
    setDestination(place.name, place.subtitle ?? kind, {
      latitude: place.latitude,
      longitude: place.longitude,
    });
    setAppsOpen(false);
    setShowAi(false);
    setShowCall(false);
    router.push({
      pathname: '/navigation',
      params: {
        destination: place.name,
        destinationSubtitle: place.subtitle ?? kind,
        lat: String(place.latitude),
        lon: String(place.longitude),
      },
    });
  };

  const focus = useFocusScope({
    id: 'landing',
    priority: 0,
    order: appsOpen ? APPS_ORDER : BASE_ORDER,
    initial: 'where-to',
    onEnter: (id) => {
      switch (id) {
        case 'where-to': openSearch(); return;
        case 'home': startSaved('home'); return;
        case 'work': startSaved('work'); return;
        case 'call': setShowCall(true); return;
        case 'prev': prevTrack(); return;
        case 'play': setPlaying((v) => !v); return;
        case 'next': nextTrack(); return;
        case 'ask-ai': setShowAi((v) => !v); return;
        case 'more': setAppsOpen((v) => !v); return;
        case 'apps-home': startSaved('home'); return;
        case 'apps-alex': setShowCall(true); return;
        case 'apps-coffee': openSearch('coffee'); return;
        case 'apps-podcasts': setPlaying((v) => !v); return;
        case 'apps-settings': router.push('/settings'); return;
      }
    },
    onBack: () => {
      if (showCall) {
        setShowCall(false);
        return true;
      }
      if (showAi) {
        setShowAi(false);
        return true;
      }
      if (appsOpen) {
        setAppsOpen(false);
        return true;
      }
      return true;
    },
  });

  return (
    <AppShell
      footer={<Dock focus={focus} onAskAi={() => setShowAi((v) => !v)} onMore={() => setAppsOpen((v) => !v)} moreActive={appsOpen} />}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'column', gap: spacing.sm }}>
        <QuickActions
          focus={focus}
          onWhereTo={() => openSearch()}
          onHome={() => startSaved('home')}
          onWork={() => startSaved('work')}
          onCall={() => setShowCall(true)}
          homeSubtitle={homePlace ? (homePlace.subtitle ?? homePlace.name) : 'Set Home'}
          workSubtitle={workPlace ? (workPlace.subtitle ?? workPlace.name) : 'Set Work'}
        />

        <View style={{ flex: 2, minHeight: 0, justifyContent: 'center' }}>
          {appsOpen ? (
            <AppsView
              focus={focus}
              onHome={() => startSaved('home')}
              onAlex={() => setShowCall(true)}
              onCoffee={() => openSearch('coffee')}
              onPodcasts={() => setPlaying((v) => !v)}
              onSettings={() => router.push('/settings')}
              homeSubtitle={homePlace?.subtitle ?? 'Tap to set'}
            />
          ) : (
            <MediaCard
              variant="full"
              focus={focus}
              playing={playing}
              track={TRACKS[trackIndex]}
              onTogglePlay={() => setPlaying((v) => !v)}
              onPrevious={prevTrack}
              onNext={nextTrack}
            />
          )}
        </View>

        {(showAi || showCall) && (
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 20,
              pointerEvents: 'box-none',
            }}
          >
            {showCall ? (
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
            ) : (
              <AiOverlay
                onClose={() => setShowAi(false)}
                prompt="Ask for coffee, traffic, or messages"
              />
            )}
          </View>
        )}
      </View>
    </AppShell>
  );
}
