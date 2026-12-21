import { useEffect, useMemo, useRef } from 'react';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import type { LatLng } from '../services/location';
import { useTheme } from '../theme/tokens';

export { GOOGLE_MAPS_KEY, hasGoogleKey } from '../config/maps';

const INITIAL_REGION: Region = {
  latitude: 37.792,
  longitude: -122.39,
  latitudeDelta: 0.045,
  longitudeDelta: 0.03,
};

type Props = {
  active: boolean;
  current?: LatLng | null;
  destination?: LatLng | null;
  route?: LatLng[];
  follow?: boolean;
  onUserPan?: () => void;
};

/** Real Google Maps surface. Activated by EXPO_PUBLIC_GOOGLE_MAPS_API_KEY. */
export function GoogleMapView({
  active,
  current = null,
  destination = null,
  route = [],
  follow = false,
  onUserPan,
}: Props) {
  const { colors, map, mode } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  const style = useMemo(() => (mode === 'dark' ? DARK_STYLE : LIGHT_STYLE), [mode]);

  useEffect(() => {
    if (!follow || !current) return;
    mapRef.current?.animateToRegion(
      {
        latitude: current.latitude,
        longitude: current.longitude,
        latitudeDelta: active ? 0.02 : 0.04,
        longitudeDelta: active ? 0.014 : 0.03,
      },
      500,
    );
  }, [active, current, follow]);

  useEffect(() => {
    if (!route.length) return;
    mapRef.current?.fitToCoordinates(route, {
      edgePadding: { top: 120, right: 48, bottom: 140, left: 48 },
      animated: true,
    });
  }, [route]);

  const initial = current
    ? { latitude: current.latitude, longitude: current.longitude, latitudeDelta: 0.04, longitudeDelta: 0.03 }
    : INITIAL_REGION;

  return (
    <MapView
      ref={mapRef}
      provider={PROVIDER_GOOGLE}
      style={{ flex: 1 }}
      initialRegion={initial}
      customMapStyle={style as never}
      showsCompass={false}
      showsTraffic
      toolbarEnabled={false}
      showsUserLocation={false}
      showsMyLocationButton={false}
      rotateEnabled={false}
      pitchEnabled={false}
      onPanDrag={() => onUserPan?.()}
    >
      {route.length > 1 && (
        <>
          <Polyline coordinates={route} strokeWidth={10} strokeColor={map.routeHalo} />
          <Polyline coordinates={route} strokeWidth={6} strokeColor={map.route} />
        </>
      )}
      {destination && <Marker coordinate={destination} pinColor={colors.primary} title="Destination" />}
      {current && <Marker coordinate={current} title="You" />}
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
