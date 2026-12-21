import { View } from 'react-native';
import { hasGoogleKey } from '../config/maps';
import type { LatLng } from '../services/location';
import { RealMap } from './RealMap';

type Props = {
  mode: 'idle' | 'preview' | 'active';
  current?: LatLng | null;
  destination?: LatLng | null;
  route?: LatLng[];
  follow?: boolean;
  heading?: number | null;
  cameraDuration?: number;
  onUserGesture?: () => void;
};

export function MapSurface({
  mode,
  current = null,
  destination = null,
  route = [],
  follow = false,
  heading = 0,
  cameraDuration,
  onUserGesture,
}: Props) {
  return (
    <View style={{ position: 'absolute', inset: 0 }}>
      {hasGoogleKey ? (
        <GoogleNative
          mode={mode}
          current={current}
          destination={destination}
          route={route}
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
          route={route}
          follow={follow}
          heading={heading}
          cameraDuration={cameraDuration}
          onUserGesture={onUserGesture}
        />
      )}
    </View>
  );
}

/** Only loaded when a Google key is configured, so Expo Go never imports native maps. */
function GoogleNative(props: Props) {
  const { GoogleMapView } = require('./GoogleMapView') as typeof import('./GoogleMapView');
  return <GoogleMapView {...props} />;
}
