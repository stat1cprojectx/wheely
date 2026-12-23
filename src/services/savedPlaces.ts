import { useAppStore } from '../store/appStore';
import { reverseGeocodePoint, type PlaceResult } from './routing';

export type SavedKind = 'home' | 'work';

/** Stand-in text for a point chosen on the map before its street name is known. */
export const PIN_LABEL = 'Selected on map';

export const savedLabel = (kind: SavedKind) => (kind === 'home' ? 'Home' : 'Work');

function write(kind: SavedKind, place: PlaceResult) {
  const { saveHomePlace, saveWorkPlace } = useAppStore.getState();
  const save = kind === 'home' ? saveHomePlace : saveWorkPlace;
  save({
    id: place.id,
    label: savedLabel(kind),
    name: place.name,
    subtitle: place.subtitle,
    latitude: place.coordinate.latitude,
    longitude: place.coordinate.longitude,
  });
}

/**
 * Saves Home or Work right away. Map picks then get their real street name in
 * the background, so "Selected on map" is not what stays saved.
 */
export function storeSavedPlace(kind: SavedKind, place: PlaceResult) {
  write(kind, place);
  if (place.name !== PIN_LABEL && place.subtitle !== PIN_LABEL) return;

  reverseGeocodePoint(place.coordinate)
    .then((reverse) => {
      if (!reverse) return;
      const state = useAppStore.getState();
      const saved = kind === 'home' ? state.homePlace : state.workPlace;
      // The rider may have saved somewhere else while we were looking this up.
      if (saved?.latitude !== place.coordinate.latitude || saved.longitude !== place.coordinate.longitude) return;
      // A tapped place keeps its own name; only a bare pin takes the looked-up one.
      write(kind, {
        ...place,
        name: place.name === PIN_LABEL ? reverse.name : place.name,
        subtitle: reverse.subtitle,
      });
    })
    .catch(() => undefined);
}
