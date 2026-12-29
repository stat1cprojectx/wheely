import { useAppStore, type CustomPlace } from '../store/appStore';
import { reverseGeocodePoint, type PlaceResult } from './routing';

export type SavedKind = 'home' | 'work';
/** What a search or map pick is saving: Home, Work or one more saved place. */
export type SaveTarget = SavedKind | 'place';

/** Stand-in text for a point chosen on the map before its street name is known. */
export const PIN_LABEL = 'Selected on map';

export const savedLabel = (kind: SaveTarget) =>
  kind === 'home' ? 'Home' : kind === 'work' ? 'Work' : 'saved place';

export const placeTitle = (place: CustomPlace) => place.customName ?? place.name;

/** One A to Z list by the name shown, whether the rider or the map named it. */
export const sortPlaces = (places: CustomPlace[]) =>
  [...places].sort((a, b) => placeTitle(a).localeCompare(placeTitle(b), undefined, { sensitivity: 'base', numeric: true }));

/** About 5 m: the same place picked again. */
const SAME_PLACE_DEGREES = 0.00005;

/** Adds a place and returns its id, or the id of the one already saved there. */
export function addPlace(place: PlaceResult) {
  const { latitude, longitude } = place.coordinate;
  const { savedPlaces, addSavedPlace } = useAppStore.getState();
  const existing = savedPlaces.find(
    (p) => Math.abs(p.latitude - latitude) < SAME_PLACE_DEGREES && Math.abs(p.longitude - longitude) < SAME_PLACE_DEGREES,
  );
  if (existing) return existing.id;

  const id = `saved-${Date.now()}`;
  addSavedPlace({ id, name: place.name, subtitle: place.subtitle, latitude, longitude });
  if (place.name === PIN_LABEL || place.subtitle === PIN_LABEL) {
    reverseGeocodePoint(place.coordinate)
      .then((reverse) => {
        if (!reverse) return;
        // Only the maps name changes, so a rename made meanwhile is kept.
        useAppStore.getState().updateSavedPlace(id, {
          ...(place.name === PIN_LABEL ? { name: reverse.name } : null),
          subtitle: reverse.subtitle,
        });
      })
      .catch(() => undefined);
  }
  return id;
}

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
