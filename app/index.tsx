import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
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
import { useAppStore } from '../src/store/appStore';
import { radius, spacing, useTheme } from '../src/theme/tokens';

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
  const [showDestination, setShowDestination] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [showCall, setShowCall] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [playing, setPlaying] = useState(false);

  const startNavigation = (destination: string, subtitle: string) => {
    setDestination(destination, subtitle);
    setShowDestination(false);
    router.push({ pathname: '/navigation', params: { destination } });
  };

  const focus = useFocusScope({
    id: 'landing',
    priority: 0,
    order: appsOpen ? APPS_ORDER : BASE_ORDER,
    initial: 'where-to',
    onEnter: (id) => {
      switch (id) {
        case 'recenter': return;
        case 'where-to': setShowDestination(true); return;
        case 'home': startNavigation('Home', '22 min • 8.4 mi'); return;
        case 'work': startNavigation('Work', '18 min • 6.1 mi'); return;
        case 'call': setShowCall(true); return;
        case 'play': setPlaying((v) => !v); return;
        case 'ask-ai': setShowAi((v) => !v); return;
        case 'more': setAppsOpen((v) => !v); return;
        case 'apps-home': startNavigation('Home', '22 min • 8.4 mi'); return;
        case 'apps-alex': setShowCall(true); return;
        case 'apps-coffee': startNavigation('Coffee', '6 min • 1.2 mi'); return;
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
          <MapSurface active={false} />
          <View style={{ position: 'absolute', right: spacing.sm, bottom: spacing.sm, zIndex: 10 }}>
            <Focusable
              id="recenter"
              focus={focus}
              onPress={() => undefined}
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

          {showDestination && (
            <DestinationOverlay onClose={() => setShowDestination(false)} onPick={startNavigation} />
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
          onWhereTo={() => setShowDestination(true)}
          onHome={() => startNavigation('Home', '22 min • 8.4 mi')}
          onWork={() => startNavigation('Work', '18 min • 6.1 mi')}
          onCall={() => setShowCall(true)}
        />

        <View style={{ flexShrink: 0 }}>
          {appsOpen ? (
            <AppsView
              focus={focus}
              onHome={() => startNavigation('Home', '22 min • 8.4 mi')}
              onAlex={() => setShowCall(true)}
              onCoffee={() => startNavigation('Coffee', '6 min • 1.2 mi')}
              onPodcasts={() => setPlaying((v) => !v)}
              onSettings={() => router.push('/settings')}
            />
          ) : (
            <MediaCard focus={focus} playing={playing} onTogglePlay={() => setPlaying((v) => !v)} />
          )}
        </View>

      </View>
    </AppShell>
  );
}
