import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { SettingsRow } from '../src/components/SettingsRow';
import { useFocusScope } from '../src/input/useFocusScope';
import { useAppStore } from '../src/store/appStore';
import { spacing, useTheme } from '../src/theme/tokens';

const ORDER = ['ask-ai', 'phone', 'home', 'office', 'settings', 'donate', 'go-back'];

export default function MoreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const setDestination = useAppStore((s) => s.setDestination);
  const [overlay, setOverlay] = useState<'ai' | 'call' | 'donate' | null>(null);

  const navigate = (destination: string, subtitle: string) => {
    setDestination(destination, subtitle);
    router.push({ pathname: '/navigation', params: { destination } });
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
        case 'home': navigate('Home', '22 min • 8.4 mi'); return;
        case 'office': navigate('Work', '18 min • 6.1 mi'); return;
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
      <View style={{ flex: 1, gap: spacing.md }}>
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
          subtitle="22 min • 8.4 mi"
          right={<MaterialIcons name="navigation" size={36} color={colors.secondary} />}
          onPress={() => navigate('Home', '22 min • 8.4 mi')}
        />
        <SettingsRow
          id="office"
          focus={focus}
          icon="work"
          iconColor={colors.primary}
          title="Office"
          subtitle="18 min • 6.1 mi"
          right={<MaterialIcons name="navigation" size={36} color={colors.primary} />}
          onPress={() => navigate('Work', '18 min • 6.1 mi')}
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
