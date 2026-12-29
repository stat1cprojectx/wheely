import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { DestinationOverlay } from '../src/components/DestinationOverlay';
import { MenuRow } from '../src/components/MenuRow';
import { SavedPlaceMapPicker } from '../src/components/SavedPlaceMapPicker';
import { SavedPlacesEditor } from '../src/components/SavedPlacesEditor';
import { SlideSwap } from '../src/components/SlideSwap';
import { VolumeRow } from '../src/components/VolumeRow';
import { useFocusScope } from '../src/input/useFocusScope';
import { useMediaVolume } from '../src/services/media';
import type { PlaceResult } from '../src/services/routing';
import { addPlace, storeSavedPlace, type SaveTarget } from '../src/services/savedPlaces';
import { useAppStore } from '../src/store/appStore';
import { releaseRinging } from '../src/store/callStore';
import { spacing, useTheme } from '../src/theme/tokens';

const ORDER = ['volume', 'phone', 'home', 'work', 'places', 'settings', 'go-back'];

export default function MoreScreen() {
  const router = useRouter();
  // Calling is on the main menu already; during a trip this is the way to it.
  const inTrip = useLocalSearchParams<{ from?: string }>().from === 'trip';
  const volume = useMediaVolume();
  // Volume entered: Up and Down move the slider until Back.
  const [adjusting, setAdjusting] = useState(false);
  const { colors } = useTheme();
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const lastContact = useAppStore((s) => s.lastContact);
  // Which saved location is being changed or added. Editing never starts a trip.
  const [editing, setEditing] = useState<SaveTarget | null>(null);
  // Update Saved Places, and the row to highlight when it opens.
  const [showPlaces, setShowPlaces] = useState(false);
  const [placeFocus, setPlaceFocus] = useState('add');
  const placesBackRef = useRef<(() => boolean) | null>(null);
  const [pickingOnMap, setPickingOnMap] = useState(false);

  const stopEditing = () => {
    setPickingOnMap(false);
    setEditing(null);
  };

  const savePlace = (place: PlaceResult) => {
    if (editing === 'place') setPlaceFocus(addPlace(place));
    else if (editing) storeSavedPlace(editing, place);
    stopEditing();
  };

  // Hardware/gesture Back steps out of the slider, map or search before More.
  useEffect(() => {
    if (!editing && !adjusting && !showPlaces) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      releaseRinging();
      if (adjusting) setAdjusting(false);
      else if (pickingOnMap) setPickingOnMap(false);
      else if (editing) setEditing(null);
      else placesBackRef.current?.();
      return true;
    });
    return () => sub.remove();
  }, [adjusting, editing, pickingOnMap, showPlaces]);

  const openPlaces = () => {
    setPlaceFocus('add');
    setShowPlaces(true);
  };

  const focus = useFocusScope({
    id: 'more',
    priority: 0,
    order: inTrip ? ORDER : ORDER.filter((id) => id !== 'phone'),
    initial: 'volume',
    onMove: (direction, current) => {
      if (!adjusting || current !== 'volume') return false;
      volume.change(direction === 'up' ? 1 : -1);
      return true;
    },
    onFocusChange: (id) => {
      if (id !== 'volume') setAdjusting(false);
    },
    onEnter: (id) => {
      switch (id) {
        case 'volume': setAdjusting((v) => !v); return;
        case 'phone': router.push('/contacts'); return;
        case 'home': setEditing('home'); return;
        case 'work': setEditing('work'); return;
        case 'places': openPlaces(); return;
        case 'settings': router.push('/settings'); return;
        case 'go-back': router.back(); return;
      }
    },
    onBack: () => {
      if (adjusting) {
        setAdjusting(false);
        return true;
      }
      router.back();
      return true;
    },
  });

  return (
    <AppShell liftsIn footer={editing || showPlaces ? null : <BackDock focus={focus} onBack={() => router.back()} />}>
      <SlideSwap
        viewKey={editing ? (pickingOnMap ? 'map' : 'search') : showPlaces ? 'places' : 'menu'}
        depth={(showPlaces ? 1 : 0) + (editing ? (pickingOnMap ? 2 : 1) : 0)}
        background={colors.background}
        style={{ flex: 1 }}
      >
        {!editing && showPlaces && (
          <SavedPlacesEditor
            backRef={placesBackRef}
            initialFocusId={placeFocus}
            onClose={() => setShowPlaces(false)}
            onAdd={() => {
              setPlaceFocus('add');
              setEditing('place');
            }}
          />
        )}

        {!editing && !showPlaces && (
          <View style={{ flex: 1, gap: spacing.md }}>
            <VolumeRow
              focus={focus}
              fraction={volume.fraction}
              adjusting={adjusting}
              onSet={volume.setFraction}
              onPress={() => setAdjusting((v) => !v)}
            />
            {inTrip && (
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
            )}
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
              id="places"
              focus={focus}
              icon="bookmarks"
              iconColor={colors.tertiary}
              title="Update Saved Places"
              subtitle="Add, rename or delete"
              trailingColor={colors.tertiary}
              onPress={openPlaces}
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
