import { useMemo } from 'react';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useTheme } from '../theme/tokens';

export { GOOGLE_MAPS_KEY, hasGoogleKey } from '../config/maps';

const ROUTE_COORDS = [
  { latitude: 37.8024, longitude: -122.4058 },
  { latitude: 37.801, longitude: -122.398 },
  { latitude: 37.7945, longitude: -122.389 },
  { latitude: 37.789, longitude: -122.382 },
  { latitude: 37.781, longitude: -122.374 },
];

const INITIAL_REGION = {
  latitude: 37.792,
  longitude: -122.39,
  latitudeDelta: 0.045,
  longitudeDelta: 0.03,
};

/** Real Google Maps surface. Activated by EXPO_PUBLIC_GOOGLE_MAPS_API_KEY. */
export function GoogleMapView({ active }: { active: boolean }) {
  const { mode } = useTheme();
  const style = useMemo(() => (mode === 'dark' ? DARK_STYLE : LIGHT_STYLE), [mode]);

  return (
    <MapView
      provider={PROVIDER_GOOGLE}
      style={{ flex: 1 }}
      initialRegion={INITIAL_REGION}
      customMapStyle={style as never}
      showsCompass={false}
      showsTraffic
      toolbarEnabled={false}
    >
      <Marker coordinate={INITIAL_REGION} title="You" />
      {active && (
        <>
          <Polyline coordinates={ROUTE_COORDS} strokeWidth={14} strokeColor="#1E3A8A" />
          <Polyline coordinates={ROUTE_COORDS} strokeWidth={7} strokeColor="#60A5FA" />
        </>
      )}
    </MapView>
  );
}

const DARK_STYLE = [
  { featureType: 'all', elementType: 'geometry', stylers: [{ color: '#0F1419' }] },
  { featureType: 'all', elementType: 'labels.text.fill', stylers: [{ color: '#94A3B8' }] },
  { featureType: 'all', elementType: 'labels.text.stroke', stylers: [{ color: '#0F1419' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#161D26' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#0F1419' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2B3542' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3B4A5E' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', elementType: 'labels', stylers: [{ visibility: 'off' }] },
];

const LIGHT_STYLE = [
  { featureType: 'all', elementType: 'geometry', stylers: [{ color: '#F4F6F9' }] },
  { featureType: 'all', elementType: 'labels.text.fill', stylers: [{ color: '#475569' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#D6E3F7' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#EAF0F6' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
];
