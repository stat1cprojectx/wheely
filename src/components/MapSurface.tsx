import { View } from 'react-native';
import { hasGoogleKey } from '../config/maps';
import { isExpoGo } from '../config/runtime';
import { useAfterSlide } from '../navigation/useSlides';
import type { LatLng } from '../services/location';
import { RealMap } from './RealMap';

type Props = {
  mode: 'idle' | 'preview' | 'active' | 'complete';
  current?: LatLng | null;
  destination?: LatLng | null;
  pendingPin?: LatLng | null;
  arrivedPin?: boolean;
  route?: LatLng[];
  traveledRoute?: LatLng[];
  remainingRoute?: LatLng[];
  follow?: boolean;
  heading?: number | null;
  cameraDuration?: number;
  recenterToken?: number;
  zoom?: number;
  lookAheadMeters?: number;
  pitch?: number;
  allowRotation?: boolean;
  northLocked?: boolean;
  snapped?: boolean;
  /** Bottom strip hidden by floating tiles; the camera centres above it. */
  coveredBottom?: number;
  onLongPress?: (coordinate: LatLng) => void;
  onMapTap?: (coordinate: LatLng, poiName?: string) => void;
  onUserGesture?: () => void;
  onRotationGesture?: () => void;
};

const expoGo = isExpoGo();

type MapLibreModule = typeof import('./MapLibreMap');

function getMapLibre(): MapLibreModule | null {
  if (expoGo) return null;
  try {
    // Only available in a dev/release build after `npx expo run:android`.
    return require('./MapLibreMap') as MapLibreModule;
  } catch {
    return null;
  }
}

const mapLibre = getMapLibre();

export function MapSurface({
  mode,
  current = null,
  destination = null,
  pendingPin = null,
  arrivedPin = false,
  route = [],
  traveledRoute = [],
  remainingRoute = [],
  follow = false,
  heading = 0,
  cameraDuration,
  recenterToken,
  zoom,
  lookAheadMeters,
  pitch,
  allowRotation,
  northLocked,
  snapped,
  coveredBottom,
  onLongPress,
  onMapTap,
  onUserGesture,
  onRotationGesture,
}: Props) {
  // Creating a map stalls the screen, so it waits for the slide to finish.
  const ready = useAfterSlide();
  const common = {
    mode,
    current,
    destination,
    pendingPin,
    arrivedPin,
    route,
    traveledRoute,
    remainingRoute,
    follow,
    heading,
    cameraDuration,
    recenterToken,
    zoom,
    lookAheadMeters,
    pitch,
    allowRotation,
    northLocked,
    snapped,
    coveredBottom,
    onLongPress,
    onMapTap,
    onUserGesture,
    onRotationGesture,
  };

  return (
    <View style={{ position: 'absolute', inset: 0 }}>
      {!ready ? null : hasGoogleKey ? (
        <GoogleNative {...common} />
      ) : mapLibre ? (
        <mapLibre.MapLibreMap {...common} />
      ) : (
        <RealMap {...common} />
      )}
    </View>
  );
}

/** Used whenever a Google key is configured (react-native-maps works in Expo Go too). */
function GoogleNative(props: Props) {
  const { GoogleMapView } = require('./GoogleMapView') as typeof import('./GoogleMapView');
  return <GoogleMapView {...props} />;
}
