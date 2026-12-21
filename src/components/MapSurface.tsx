import Constants from 'expo-constants';
import { View } from 'react-native';
import { hasGoogleKey } from '../config/maps';
import type { LatLng } from '../services/location';
import { RealMap } from './RealMap';

type Props = {
  mode: 'idle' | 'preview' | 'active' | 'complete';
  current?: LatLng | null;
  destination?: LatLng | null;
  origin?: LatLng | null;
  arrivedPin?: boolean;
  route?: LatLng[];
  traveledRoute?: LatLng[];
  remainingRoute?: LatLng[];
  follow?: boolean;
  heading?: number | null;
  cameraDuration?: number;
  onUserGesture?: () => void;
};

const isExpoGo = Constants.appOwnership === 'expo';

type MapLibreModule = typeof import('./MapLibreMap');

function getMapLibre(): MapLibreModule | null {
  if (isExpoGo) return null;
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
  origin = null,
  arrivedPin = false,
  route = [],
  traveledRoute = [],
  remainingRoute = [],
  follow = false,
  heading = 0,
  cameraDuration,
  onUserGesture,
}: Props) {
  return (
    <View style={{ position: 'absolute', inset: 0 }}>
      {isExpoGo || (!hasGoogleKey && !mapLibre) ? (
        <RealMap
          mode={mode}
          current={current}
          destination={destination}
          origin={origin}
          arrivedPin={arrivedPin}
          route={route}
          traveledRoute={traveledRoute}
          remainingRoute={remainingRoute}
          follow={follow}
          heading={heading}
          cameraDuration={cameraDuration}
          onUserGesture={onUserGesture}
        />
      ) : hasGoogleKey ? (
        <GoogleNative
          mode={mode}
          current={current}
          destination={destination}
          origin={origin}
          arrivedPin={arrivedPin}
          route={route}
          traveledRoute={traveledRoute}
          remainingRoute={remainingRoute}
          follow={follow}
          heading={heading}
          cameraDuration={cameraDuration}
          onUserGesture={onUserGesture}
        />
      ) : mapLibre ? (
        <mapLibre.MapLibreMap
          mode={mode}
          current={current}
          destination={destination}
          origin={origin}
          arrivedPin={arrivedPin}
          route={route}
          traveledRoute={traveledRoute}
          remainingRoute={remainingRoute}
          follow={follow}
          heading={heading}
          cameraDuration={cameraDuration}
          onUserGesture={onUserGesture}
        />
      ) : (
        <RealMap
          mode={mode}
          current={current}
          destination={destination}
          origin={origin}
          arrivedPin={arrivedPin}
          route={route}
          traveledRoute={traveledRoute}
          remainingRoute={remainingRoute}
          follow={follow}
          heading={heading}
          cameraDuration={cameraDuration}
          onUserGesture={onUserGesture}
        />
      )}
    </View>
  );
}

/** Legacy optional surface, only active when a Google key is explicitly configured. */
function GoogleNative(props: Props) {
  const { GoogleMapView } = require('./GoogleMapView') as typeof import('./GoogleMapView');
  return <GoogleMapView {...props} />;
}

