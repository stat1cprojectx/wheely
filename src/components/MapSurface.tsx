import { View } from 'react-native';
import { hasGoogleKey } from '../config/maps';
import { VectorMap } from './VectorMap';

export function MapSurface({ active }: { active: boolean }) {
  return (
    <View style={{ position: 'absolute', inset: 0 }}>
      {hasGoogleKey ? <GoogleMapView active={active} /> : <VectorMap active={active} />}
    </View>
  );
}

/** Only loaded when a Google key is configured, so Expo Go never imports native maps. */
function GoogleMapView({ active }: { active: boolean }) {
  const { GoogleMapView: NativeMap } = require('./GoogleMapView') as typeof import('./GoogleMapView');
  return <NativeMap active={active} />;
}
