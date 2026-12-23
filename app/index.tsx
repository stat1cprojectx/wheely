import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { CallCard } from '../src/components/CallCard';
import { CallSection } from '../src/components/CallSection';
import { Dock } from '../src/components/Dock';
import { MediaCard } from '../src/components/MediaCard';
import { QuickActions } from '../src/components/QuickActions';
import { useFocusScope } from '../src/input/useFocusScope';
import { useAppStore } from '../src/store/appStore';
import { isCallLive, useCallStore } from '../src/store/callStore';
import { spacing } from '../src/theme/tokens';

const TRACKS = [
  { title: 'Everything In Its Right Place', artist: 'Radiohead • Kid A' },
  { title: 'Midnight City', artist: "M83 • Hurry Up, We're Dreaming" },
  { title: 'Nightcall', artist: 'Kavinsky • OutRun' },
];

const ORDER = ['where-to', 'home', 'work', 'call', 'prev', 'play', 'next', 'more'];
// The call card covers the contacts tile and media; the trip cards stay usable.
const CALL_ORDER = ['where-to', 'home', 'work', 'call-hangup', 'more'];

export default function LandingScreen() {
  const router = useRouter();
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const setDestination = useAppStore((s) => s.setDestination);
  const playing = useAppStore((s) => s.mediaPlaying);
  const toggleMedia = useAppStore((s) => s.toggleMedia);
  const lastContact = useAppStore((s) => s.lastContact);
  const callStatus = useCallStore((s) => s.status);
  const [trackIndex, setTrackIndex] = useState(0);
  const prevTrack = () => setTrackIndex((i) => (i - 1 + TRACKS.length) % TRACKS.length);
  const nextTrack = () => setTrackIndex((i) => (i + 1) % TRACKS.length);

  // All destination search, map picking, preview, and riding live on
  // /navigation; landing stays a clean stacked menu of shortcuts, media, and dock.
  const openSearch = (initialQuery?: string, saveAs?: 'home' | 'work') => {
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

  const openMore = () => router.push('/more');
  const openContacts = () => router.push('/contacts');

  const focus = useFocusScope({
    id: 'landing',
    priority: 0,
    order: isCallLive(callStatus) ? CALL_ORDER : ORDER,
    initial: 'where-to',
    onEnter: (id) => {
      switch (id) {
        case 'where-to': openSearch(); return;
        case 'home': startSaved('home'); return;
        case 'work': startSaved('work'); return;
        case 'call': openContacts(); return;
        case 'prev': prevTrack(); return;
        case 'play': toggleMedia(); return;
        case 'next': nextTrack(); return;
        case 'more': openMore(); return;
      }
    },
    onBack: () => true,
  });

  return (
    <AppShell
      hostsCall
      footer={<Dock focus={focus} onMore={openMore} />}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'column', gap: spacing.sm }}>
        <QuickActions
          show={['where-to', 'home', 'work']}
          focus={focus}
          onWhereTo={() => openSearch()}
          onHome={() => startSaved('home')}
          onWork={() => startSaved('work')}
          onCall={openContacts}
          homeSubtitle={homePlace ? (homePlace.subtitle ?? homePlace.name) : 'Set Home'}
          workSubtitle={workPlace ? (workPlace.subtitle ?? workPlace.name) : 'Set Work'}
        />

        <CallSection
          fill={3}
          status={callStatus}
          renderCall={(view) => <CallCard view={view} large />}
          media={
            <>
              <QuickActions
                show={['call']}
                focus={focus}
                onWhereTo={() => openSearch()}
                onHome={() => startSaved('home')}
                onWork={() => startSaved('work')}
                onCall={openContacts}
                callSubtitle={lastContact?.name}
              />
              <View style={{ flex: 2, minHeight: 0, justifyContent: 'center' }}>
                <MediaCard
                  variant="full"
                  focus={focus}
                  playing={playing}
                  track={TRACKS[trackIndex]}
                  onTogglePlay={toggleMedia}
                  onPrevious={prevTrack}
                  onNext={nextTrack}
                />
              </View>
            </>
          }
        />
      </View>
    </AppShell>
  );
}
