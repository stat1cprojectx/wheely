import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { MenuRow } from '../src/components/MenuRow';
import { SavedPlaceMapPicker } from '../src/components/SavedPlaceMapPicker';
import { SlideSwap } from '../src/components/SlideSwap';
import { useFocusScope } from '../src/input/useFocusScope';
import type { PlaceResult } from '../src/services/routing';
import { storeSavedPlace, type SavedKind } from '../src/services/savedPlaces';
import { useAppStore } from '../src/store/appStore';
import { consumeCallBack } from '../src/store/callStore';
import { spacing, useTheme } from '../src/theme/tokens';

const ORDER = ['phone', 'home', 'work', 'settings', 'go-back'];

export default function MoreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const lastContact = useAppStore((s) => s.lastContact);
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
      if (consumeCallBack()) return true;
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
        case 'phone': router.push('/contacts'); return;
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
    <AppShell liftsIn footer={editing ? null : <BackDock focus={focus} onBack={() => router.back()} />}>
      <SlideSwap
        viewKey={!editing ? 'menu' : pickingOnMap ? 'map' : 'search'}
        depth={!editing ? 0 : pickingOnMap ? 2 : 1}
        background={colors.background}
        style={{ flex: 1 }}
      >
        {!editing && (
          <View style={{ flex: 1, gap: spacing.md }}>
            <MenuRow
              id="phone"
              focus={focus}
              icon="call"
              iconColor={colors.success}
              title="Call someone?"
              subtitle={lastContact?.name ?? 'Favourites & phone contacts'}
              trailingColor={colors.onSurfaceVariant}
              onPress={() => router.push('/contacts')}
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
          </View>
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
      </SlideSwap>
    </AppShell>
  );
}
