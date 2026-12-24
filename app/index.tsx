import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { CallCard } from '../src/components/CallCard';
import { CallSection } from '../src/components/CallSection';
import { Dock } from '../src/components/Dock';
import { MediaCard } from '../src/components/MediaCard';
import { ShortcutCard } from '../src/components/QuickActions';
import { useFocusScope } from '../src/input/useFocusScope';
import { skipTrack, togglePlayback } from '../src/services/media';
import { useAppStore } from '../src/store/appStore';
import { isCallLive, useCallStore } from '../src/store/callStore';
import { spacing, useTheme } from '../src/theme/tokens';

const ORDER = ['where-to', 'call', 'prev', 'play', 'next', 'more'];
// The call card covers the contacts tile and media; Where to? stays usable.
const CALL_ORDER = ['where-to', 'call-hangup', 'more'];

export default function LandingScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const playing = useAppStore((s) => s.mediaPlaying);
  const mediaStarted = useAppStore((s) => s.mediaStarted);
  const lastContact = useAppStore((s) => s.lastContact);
  const callStatus = useCallStore((s) => s.status);
  // All destination search (with Home and Work), map picking, preview, and
  // riding live on /navigation; landing stays a clean menu, media, and dock.
  const openSearch = () => router.push({ pathname: '/navigation', params: { openSearch: 'destination' } });
  const openMore = () => router.push('/more');
  const openContacts = () => router.push('/contacts');

  const focus = useFocusScope({
    id: 'landing',
    priority: 0,
    // PLAY SONGS is a single stop until the media card replaces it.
    order: isCallLive(callStatus)
      ? CALL_ORDER
      : mediaStarted
        ? ORDER
        : ORDER.filter((id) => id !== 'prev' && id !== 'next'),
    initial: 'where-to',
    onEnter: (id) => {
      switch (id) {
        case 'where-to': openSearch(); return;
        case 'call': openContacts(); return;
        case 'prev': skipTrack('previous'); return;
        case 'play': togglePlayback(); return;
        case 'next': skipTrack('next'); return;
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
      {/* Six equal rows: Where to?, then Call someone? (1) and media (4). */}
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'column', gap: spacing.sm }}>
        <ShortcutCard
          id="where-to"
          focus={focus}
          label="Where to?"
          subtitle="Search, Home or Work"
          icon="search"
          iconColor={colors.onSuccess}
          tileColor={colors.success}
          onPress={openSearch}
          style={{ flex: 1, minHeight: 52 }}
        />

        <CallSection
          fill={5}
          status={callStatus}
          renderCall={(view) => <CallCard view={view} large />}
          media={
            <>
              <ShortcutCard
                id="call"
                focus={focus}
                label="Call someone?"
                subtitle={lastContact?.name ?? 'Favourites & phone contacts'}
                icon="call"
                iconColor={colors.success}
                onPress={openContacts}
                style={{ flex: 1, minHeight: 52 }}
              />
              <View style={{ flex: 4, minHeight: 0 }}>
                <MediaCard
                  variant="full"
                  focus={focus}
                  playing={playing}
                  onTogglePlay={togglePlayback}
                  onPrevious={() => skipTrack('previous')}
                  onNext={() => skipTrack('next')}
                />
              </View>
            </>
          }
        />
      </View>
    </AppShell>
  );
}
