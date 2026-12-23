import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { Focusable } from '../src/components/Focusable';
import { SavedPlaceMapPicker } from '../src/components/SavedPlaceMapPicker';
import { useFocusScope, type FocusApi } from '../src/input/useFocusScope';
import type { PlaceResult } from '../src/services/routing';
import { storeSavedPlace, type SavedKind } from '../src/services/savedPlaces';
import { useAppStore } from '../src/store/appStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const ORDER = ['phone', 'home', 'work', 'settings', 'go-back'];

type RowProps = {
  id: string;
  focus: FocusApi;
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  title: string;
  subtitle: string;
  trailingIcon?: keyof typeof MaterialIcons.glyphMap;
  trailingColor: string;
  onPress: () => void;
};

/** One of the equal-height cards, styled after design/more_menu. */
function MenuRow({ id, focus, icon, iconColor, title, subtitle, trailingIcon = 'chevron-right', trailingColor, onPress }: RowProps) {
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
        maxHeight: 112,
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
          backgroundColor: colors.surfaceContainerHigh,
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
  const [overlay, setOverlay] = useState<'call' | null>(null);
  // Which saved location is being changed. Editing never starts a trip.
  const [editing, setEditing] = useState<SavedKind | null>(null);
  const [pickingOnMap, setPickingOnMap] = useState(false);

  const stopEditing = () => {
    setPickingOnMap(false);
    setEditing(null);
  };

  const savePlace = (place: PlaceResult) => {
    if (editing) storeSavedPlace(editing, place);
    stopEditing();
  };

  // Hardware/gesture Back steps out of the map, then the search, before More.
  useEffect(() => {
    if (!editing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pickingOnMap) setPickingOnMap(false);
      else setEditing(null);
      return true;
    });
    return () => sub.remove();
  }, [editing, pickingOnMap]);

  const focus = useFocusScope({
    id: 'more',
    priority: 0,
    order: ORDER,
    initial: 'phone',
    onEnter: (id) => {
      switch (id) {
        case 'phone': setOverlay('call'); return;
        case 'home': setEditing('home'); return;
        case 'work': setEditing('work'); return;
        case 'settings': router.push('/settings'); return;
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
        {!editing && (
          <>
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
              title="Update Home"
              subtitle={homePlace?.name ?? 'Set home location'}
              trailingIcon="edit-location-alt"
              trailingColor={colors.secondary}
              onPress={() => setEditing('home')}
            />
            <MenuRow
              id="work"
              focus={focus}
              icon="work"
              iconColor={colors.primary}
              title="Update Work"
              subtitle={workPlace?.name ?? 'Set work location'}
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
          </>
        )}

        {editing && !pickingOnMap && (
          <DestinationOverlay
            autoFocus
            saveAs={editing}
            onClose={stopEditing}
            onPick={savePlace}
            onPickOnMap={() => setPickingOnMap(true)}
          />
        )}
        {editing && pickingOnMap && (
          <SavedPlaceMapPicker kind={editing} onPick={savePlace} onCancel={() => setPickingOnMap(false)} />
        )}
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
      </View>
    </AppShell>
  );
}
