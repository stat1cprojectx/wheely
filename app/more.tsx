import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { Focusable } from '../src/components/Focusable';
import { useFocusScope, type FocusApi } from '../src/input/useFocusScope';
import type { PlaceResult } from '../src/services/routing';
import { useAppStore } from '../src/store/appStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const ORDER = ['ask-ai', 'phone', 'home', 'office', 'settings', 'donate', 'go-back'];

type RowProps = {
  id: string;
  focus: FocusApi;
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  tileColor?: string;
  title: string;
  subtitle: string;
  trailingIcon?: keyof typeof MaterialIcons.glyphMap;
  trailingColor: string;
  onPress: () => void;
};

/** One of the six equal-height cards in design/more_menu. */
function MenuRow({ id, focus, icon, iconColor, tileColor, title, subtitle, trailingIcon = 'chevron-right', trailingColor, onPress }: RowProps) {
  const { colors } = useTheme();
  return (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={`${title}. ${subtitle}`}
      radius={radius.xl}
      style={{
        flex: 1,
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.md,
        paddingRight: spacing.lg,
        backgroundColor: colors.surfaceContainer,
        borderColor: colors.outlineVariant,
      }}
    >
      <View
        style={{
          alignSelf: 'stretch',
          aspectRatio: 1,
          borderRadius: radius.lg,
          backgroundColor: tileColor ?? colors.surfaceContainerHigh,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons name={icon} size={52} color={iconColor} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={2}>{title}</Text>
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{subtitle}</Text>
      </View>
      <MaterialIcons name={trailingIcon} size={trailingIcon === 'chevron-right' ? 42 : 32} color={trailingColor} />
    </Focusable>
  );
}

export default function MoreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const saveHomePlace = useAppStore((s) => s.saveHomePlace);
  const saveWorkPlace = useAppStore((s) => s.saveWorkPlace);
  const [overlay, setOverlay] = useState<'ai' | 'call' | 'donate' | null>(null);
  // Which saved location is being changed. Editing never starts a trip.
  const [editing, setEditing] = useState<'home' | 'work' | null>(null);

  const savePlace = (place: PlaceResult) => {
    const saved = {
      id: place.id,
      name: place.name,
      subtitle: place.subtitle,
      latitude: place.coordinate.latitude,
      longitude: place.coordinate.longitude,
    };
    if (editing === 'home') saveHomePlace({ ...saved, label: 'Home' });
    if (editing === 'work') saveWorkPlace({ ...saved, label: 'Work' });
    setEditing(null);
  };

  // Hardware/gesture Back closes the search instead of leaving More.
  useEffect(() => {
    if (!editing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setEditing(null);
      return true;
    });
    return () => sub.remove();
  }, [editing]);

  const focus = useFocusScope({
    id: 'more',
    priority: 0,
    order: ORDER,
    initial: 'ask-ai',
    onEnter: (id) => {
      switch (id) {
        case 'ask-ai': setOverlay('ai'); return;
        case 'phone': setOverlay('call'); return;
        case 'home': setEditing('home'); return;
        case 'office': setEditing('work'); return;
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

  return (
    <AppShell footer={editing ? null : <BackDock focus={focus} onBack={() => router.back()} />}>
      <View style={{ flex: 1, gap: spacing.md, position: 'relative' }}>
        <MenuRow
          id="ask-ai"
          focus={focus}
          icon="auto-awesome"
          iconColor={colors.onPrimary}
          tileColor={colors.primary}
          title="Ask AI"
          subtitle="Voice assistant & smart search"
          trailingColor={colors.primary}
          onPress={() => setOverlay('ai')}
        />
        <MenuRow
          id="phone"
          focus={focus}
          icon="call"
          iconColor={colors.success}
          title="Phone & Recent Contacts"
          subtitle="Alex • 12 min ago"
          trailingColor={colors.onSurfaceVariant}
          onPress={() => setOverlay('call')}
        />
        <MenuRow
          id="home"
          focus={focus}
          icon="home"
          iconColor={colors.secondary}
          title="Home"
          subtitle={homePlace?.name ?? 'Set home location'}
          trailingIcon="edit-location-alt"
          trailingColor={colors.secondary}
          onPress={() => setEditing('home')}
        />
        <MenuRow
          id="office"
          focus={focus}
          icon="work"
          iconColor={colors.primary}
          title="Office"
          subtitle={workPlace?.name ?? 'Set office location'}
          trailingIcon="edit-location-alt"
          trailingColor={colors.primary}
          onPress={() => setEditing('work')}
        />
        <MenuRow
          id="settings"
          focus={focus}
          icon="settings"
          iconColor={colors.onSurfaceVariant}
          title="Settings"
          subtitle="Display, audio, connections"
          trailingColor={colors.onSurfaceVariant}
          onPress={() => router.push('/settings')}
        />
        <MenuRow
          id="donate"
          focus={focus}
          icon="volunteer-activism"
          iconColor={colors.tertiary}
          title="Donate"
          subtitle="Support Wheely"
          trailingColor={colors.tertiary}
          onPress={() => setOverlay('donate')}
        />

        {editing && (
          <DestinationOverlay
            autoFocus
            saveAs={editing}
            onClose={() => setEditing(null)}
            onPick={savePlace}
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
