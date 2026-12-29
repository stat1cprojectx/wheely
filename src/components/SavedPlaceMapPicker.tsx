import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusScope } from '../input/useFocusScope';
import { getCurrentLocation, watchLocation, type LatLng } from '../services/location';
import type { PlaceResult } from '../services/routing';
import { PIN_LABEL, type SaveTarget } from '../services/savedPlaces';
import { useNavigationStore } from '../store/navigationStore';
import { spacing } from '../theme/tokens';
import { MapBackdrop } from './MapBackdrop';
import { MapPickControls, mapPickOrder, useMapPick } from './mapPick';
import { MapSurface } from './MapSurface';

type Props = {
  kind: SaveTarget;
  onPick: (place: PlaceResult) => void;
  onCancel: () => void;
};

/**
 * Full-screen map for saving Home, Work or another place. It keeps its own location and
 * camera state, so a ride running underneath is not touched.
 */
export function SavedPlaceMapPicker({ kind, onPick, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  // The map runs to the screen edges, past the page padding around the controls.
  const coveredBottom = spacing.page + insets.bottom;
  const [current, setCurrent] = useState<LatLng | null>(() => useNavigationStore.getState().current);
  const [follow, setFollow] = useState(true);
  const [northLocked, setNorthLocked] = useState(false);
  const [recenterToken, setRecenterToken] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : 'Location unavailable');
  const locate = () => {
    getCurrentLocation().then(setCurrent).catch(fail);
  };

  useEffect(() => {
    locate();
    return watchLocation(setCurrent, fail);
  }, []);

  const pick = useMapPick({
    active: true,
    onPlace: (coordinate, name, subtitle) => onPick({ id: 'map-place', name, subtitle, coordinate }),
    onPin: () => scope.focus('pick-confirm'),
  });

  const confirm = () => {
    const coordinate = pick.pendingPin;
    if (!coordinate) return;
    onPick({
      id: `map-pin-${Date.now()}`,
      name: PIN_LABEL,
      subtitle: `${coordinate.latitude.toFixed(5)}, ${coordinate.longitude.toFixed(5)}`,
      coordinate,
    });
  };

  const recenter = () => {
    setNorthLocked(false);
    setRecenterToken((token) => token + 1);
    setFollow(true);
    locate();
  };

  const lockNorth = () => {
    setNorthLocked(true);
    setFollow(true);
    setRecenterToken((token) => token + 1);
  };

  const scope = useFocusScope({
    id: 'saved-place-map',
    priority: 10,
    order: mapPickOrder(pick.pendingPin),
    initial: 'pick-cancel',
    onEnter: (id) => {
      switch (id) {
        case 'pick-confirm': confirm(); return;
        case 'pick-again': pick.clearPin(); return;
        case 'pick-cancel': onCancel(); return;
        case 'pick-recenter': recenter(); return;
        case 'pick-north': lockNorth(); return;
      }
    },
    onBack: () => {
      onCancel();
      return true;
    },
  });

  return (
    <View style={{ flex: 1 }}>
      <View style={{ position: 'absolute', top: 0, left: -spacing.page, right: -spacing.page, bottom: -coveredBottom }}>
        <MapBackdrop coveredBottom={coveredBottom}>
          <MapSurface
            mode="idle"
            coveredBottom={coveredBottom}
            current={current}
            pendingPin={pick.pendingPin}
            follow={follow}
            heading={0}
            recenterToken={recenterToken}
            allowRotation
            northLocked={northLocked}
            onMapTap={pick.handleTap}
            onLongPress={pick.handleLongPress}
            onUserGesture={() => setFollow(false)}
            onRotationGesture={
              northLocked
                ? () => {
                    setNorthLocked(false);
                    setFollow(false);
                  }
                : undefined
            }
          />
        </MapBackdrop>
      </View>
      <MapPickControls
        focus={scope}
        pendingPin={pick.pendingPin}
        northLocked={northLocked}
        saveAs={kind}
        error={error}
        onConfirm={confirm}
        onPickAgain={pick.clearPin}
        onCancel={onCancel}
        onRecenter={recenter}
        onLockNorth={lockNorth}
      />
    </View>
  );
}
