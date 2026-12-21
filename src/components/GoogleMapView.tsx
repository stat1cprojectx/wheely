import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import MapView, { Marker, Polygon, Polyline, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import type { LatLng } from '../services/location';
import { createRiderArrowRing, offsetCoordinate } from '../services/routing';
import { useTheme } from '../theme/tokens';

export { GOOGLE_MAPS_KEY, hasGoogleKey } from '../config/maps';

const INITIAL_REGION: Region = {
  latitude: 37.792,
  longitude: -122.39,
  latitudeDelta: 0.045,
  longitudeDelta: 0.03,
};

const LOOK_AHEAD_METERS = 55;
const NAV_PITCH = 52;
const NAV_ZOOM = 18;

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

function normalizeBearing(value: number) {
  return ((value % 360) + 360) % 360;
}

/** Real Google Maps surface. Activated by EXPO_PUBLIC_GOOGLE_MAPS_API_KEY. */
export function GoogleMapView({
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
  cameraDuration = 900,
  onUserGesture,
}: Props) {
  const { colors, map, mode: themeMode } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  const style = useMemo(() => (themeMode === 'dark' ? DARK_STYLE : LIGHT_STYLE), [themeMode]);

  useEffect(() => {
    if (mode !== 'idle' || !follow || !current) return;
    mapRef.current?.animateToRegion(
      {
        latitude: current.latitude,
        longitude: current.longitude,
        latitudeDelta: 0.04,
        longitudeDelta: 0.03,
      },
      500,
    );
  }, [current, follow, mode]);

  useEffect(() => {
    if (mode !== 'preview' || route.length < 2) return;
    mapRef.current?.fitToCoordinates(route, {
      edgePadding: { top: 130, right: 40, bottom: 150, left: 40 },
      animated: true,
    });
  }, [mode, route]);

  useEffect(() => {
    if (mode !== 'complete') return;
    const points = [origin, current, destination].filter((p): p is LatLng => !!p);
    if (points.length === 0) return;
    mapRef.current?.fitToCoordinates(points, {
      edgePadding: { top: 140, right: 48, bottom: 170, left: 48 },
      animated: true,
    });
  }, [current, destination, mode, origin]);

  useEffect(() => {
    if (mode !== 'active' || !follow || !current) return;
    const bearing = normalizeBearing(heading ?? current.heading ?? 0);
    const center = offsetCoordinate(current, bearing, LOOK_AHEAD_METERS);
    mapRef.current?.animateCamera(
      { center, heading: bearing, pitch: NAV_PITCH, zoom: NAV_ZOOM },
      { duration: cameraDuration },
    );
  }, [cameraDuration, current, follow, heading, mode]);

  const initial = current
    ? { latitude: current.latitude, longitude: current.longitude, latitudeDelta: 0.04, longitudeDelta: 0.03 }
    : INITIAL_REGION;
  const isActive = mode === 'active';
  const hasSplitRoute = traveledRoute.length > 1 || remainingRoute.length > 1;
  const visibleRemaining = hasSplitRoute ? remainingRoute : route;
  const riderArrow = useMemo(
    () =>
      current && isActive
        ? createRiderArrowRing(current, normalizeBearing(heading ?? current.heading ?? 0))
        : [],
    [current, heading, isActive],
  );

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
      rotateEnabled={isActive}
      pitchEnabled={isActive}
      scrollDuringRotateOrZoomEnabled
      onPanDrag={() => onUserGesture?.()}
      onRegionChange={(_, details) => {
        if (details.isGesture) onUserGesture?.();
      }}
    >
      {traveledRoute.length > 1 && (
        <>
          <Polyline coordinates={traveledRoute} strokeWidth={8} strokeColor={map.routeTraveledHalo} />
          <Polyline coordinates={traveledRoute} strokeWidth={4} strokeColor={map.routeTraveled} />
        </>
      )}
      {visibleRemaining.length > 1 && (
        <>
          <Polyline coordinates={visibleRemaining} strokeWidth={10} strokeColor={map.routeHalo} />
          <Polyline coordinates={visibleRemaining} strokeWidth={6} strokeColor={map.route} />
        </>
      )}
      {origin && <Marker coordinate={origin} pinColor={colors.success} title="Start" />}
      {destination && arrivedPin && (
        <Marker coordinate={destination} anchor={{ x: 0.5, y: 0.5 }} title="Destination">
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: colors.error,
              borderWidth: 4,
              borderColor: colors.onError,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.onError }} />
          </View>
        </Marker>
      )}
      {destination && !arrivedPin && <Marker coordinate={destination} pinColor={colors.primary} title="Destination" />}
      {current && !isActive && <Marker coordinate={current} title="You" />}
      {riderArrow.length > 0 && (
        <Polygon
          coordinates={riderArrow}
          fillColor={map.puckHalo}
          strokeColor={map.puckRing}
          strokeWidth={2}
        />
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
