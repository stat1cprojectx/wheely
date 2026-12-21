import { View } from 'react-native';
import { hasGoogleKey } from '../config/maps';
import type { LatLng } from '../services/location';
import { RealMap } from './RealMap';

type Props = {
  active: boolean;
  current?: LatLng | null;
  destination?: LatLng | null;
  route?: LatLng[];
  follow?: boolean;
  onUserPan?: () => void;
};

export function MapSurface({ active, current = null, destination = null, route = [], follow = false, onUserPan }: Props) {
  return (
    <View style={{ position: 'absolute', inset: 0 }}>
      {hasGoogleKey ? (
        <GoogleNative
          active={active}
          current={current}
          destination={destination}
          route={route}
          follow={follow}
          onUserPan={onUserPan}
        />
      ) : (
        <RealMap
          active={active}
          current={current}
          destination={destination}
          route={route}
          follow={follow}
          onUserPan={onUserPan}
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
