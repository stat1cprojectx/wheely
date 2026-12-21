import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { SettingsRow } from '../src/components/SettingsRow';
import { useFocusScope } from '../src/input/useFocusScope';
import type { PlaceResult } from '../src/services/routing';
import { useAppStore } from '../src/store/appStore';
import { spacing, useTheme } from '../src/theme/tokens';

const ORDER = ['ask-ai', 'phone', 'home', 'office', 'settings', 'donate', 'go-back'];

export default function MoreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const setDestination = useAppStore((s) => s.setDestination);
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const saveHomePlace = useAppStore((s) => s.saveHomePlace);
  const saveWorkPlace = useAppStore((s) => s.saveWorkPlace);
  const [overlay, setOverlay] = useState<'ai' | 'call' | 'donate' | 'destination' | null>(null);
  const [saveAs, setSaveAs] = useState<'home' | 'work' | null>(null);

  const startPlace = (place: PlaceResult, rememberAs?: 'home' | 'work' | null) => {
    setDestination(place.name, place.subtitle, place.coordinate);
    if (rememberAs === 'home') {
      saveHomePlace({ id: place.id, label: 'Home', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
    }
    if (rememberAs === 'work') {
      saveWorkPlace({ id: place.id, label: 'Work', name: place.name, subtitle: place.subtitle, latitude: place.coordinate.latitude, longitude: place.coordinate.longitude });
    }
    setOverlay(null);
    setSaveAs(null);
    router.push({
      pathname: '/navigation',
      params: { destination: place.name, lat: String(place.coordinate.latitude), lon: String(place.coordinate.longitude) },
    });
  };

  const startSaved = (kind: 'home' | 'work') => {
    const place = kind === 'home' ? homePlace : workPlace;
    if (!place) {
      setSaveAs(kind);
      setOverlay('destination');
      return;
    }
    startPlace({
      id: place.id,
      name: place.name,
      subtitle: place.subtitle ?? kind,
      coordinate: { latitude: place.latitude, longitude: place.longitude },
    });
  };

  const focus = useFocusScope({
    id: 'more',
    priority: 0,
    order: ORDER,
    initial: 'ask-ai',
    onEnter: (id) => {
      switch (id) {
        case 'ask-ai': setOverlay('ai'); return;
        case 'phone': setOverlay('call'); return;
        case 'home': startSaved('home'); return;
        case 'office': startSaved('work'); return;
        case 'settings': router.push('/settings'); return;
        case 'donate': setOverlay('donate'); return;
        case 'go-back': router.back(); return;
      }
    },
    onBack: () => {
      router.back();
      return true;
    },
  });

  const chevron = (color: string) => <MaterialIcons name="chevron-right" size={38} color={color} />;

  return (
    <AppShell footer={<BackDock focus={focus} onBack={() => router.back()} />}>
      <View style={{ flex: 1, gap: spacing.md, position: 'relative' }}>
        <SettingsRow
          id="ask-ai"
          focus={focus}
          icon="auto-awesome"
          iconColor={colors.onPrimary}
          iconBackground={colors.primary}
          title="Ask AI"
          subtitle="Voice assistant & smart search"
          right={chevron(colors.primary)}
          onPress={() => setOverlay('ai')}
        />
        <SettingsRow
          id="phone"
          focus={focus}
          icon="call"
          iconColor={colors.success}
          title="Phone & Recent Contacts"
          subtitle="Alex • 12 min ago"
          right={chevron(colors.onSurfaceVariant)}
          onPress={() => setOverlay('call')}
        />
        <SettingsRow
          id="home"
          focus={focus}
          icon="home"
          iconColor={colors.secondary}
          title="Home"
          subtitle={homePlace?.name ?? 'Tap to set home'}
          right={<MaterialIcons name="navigation" size={36} color={colors.secondary} />}
          onPress={() => startSaved('home')}
        />
        <SettingsRow
          id="office"
          focus={focus}
          icon="work"
          iconColor={colors.primary}
          title="Office"
          subtitle={workPlace?.name ?? 'Tap to set work'}
          right={<MaterialIcons name="navigation" size={36} color={colors.primary} />}
          onPress={() => startSaved('work')}
        />
        <SettingsRow
          id="settings"
          focus={focus}
          icon="settings"
          iconColor={colors.onSurfaceVariant}
          title="Settings"
          subtitle="Display, audio, connections"
          right={chevron(colors.onSurfaceVariant)}
          onPress={() => router.push('/settings')}
        />
        <SettingsRow
          id="donate"
          focus={focus}
          icon="volunteer-activism"
          iconColor={colors.tertiary}
          title="Donate"
          subtitle="Support Wheely"
          right={chevron(colors.tertiary)}
          onPress={() => setOverlay('donate')}
        />

        {overlay === 'destination' && (
          <DestinationOverlay
            onClose={() => { setOverlay(null); setSaveAs(null); }}
            onPick={(place) => startPlace(place, saveAs)}
            saveAs={saveAs}
            initialQuery=""
          />
        )}
        {overlay === 'ai' && <AiOverlay onClose={() => setOverlay(null)} prompt="Say a destination or ask a question" />}
        {overlay === 'call' && (
          <AiOverlay
            scopeId="more-call-overlay"
            closeId="more-call-end"
            closeLabel="End call"
            title="Calling Alex…"
            prompt="Intercom • Hands-free"
            icon="call"
            accent={colors.success}
            onClose={() => setOverlay(null)}
          />
        )}
        {overlay === 'donate' && (
          <AiOverlay
            scopeId="donate-overlay"
            closeId="donate-close"
            closeLabel="Close"
            title="Support Wheely"
            prompt="Thanks for riding with Wheely"
            icon="volunteer-activism"
            accent={colors.tertiary}
            onClose={() => setOverlay(null)}
          />
        )}
      </View>
    </AppShell>
  );
}
