import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import { accuracyHaloRadius, angleFromNorth } from '../services/camera';
import type { LatLng } from '../services/location';
import { offsetCoordinate } from '../services/routing';
import { useTheme } from '../theme/tokens';
import { RiderPuck } from './RiderPuck';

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
const IDLE_ZOOM = 18;
const IDLE_DELTA = 0.012;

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
  allowRotation?: boolean;
  northLocked?: boolean;
  snapped?: boolean;
  onLongPress?: (coordinate: LatLng) => void;
  onMapTap?: (coordinate: LatLng, poiName?: string) => void;
  onUserGesture?: () => void;
  onRotationGesture?: () => void;
};

function normalizeBearing(value: number) {
  return ((value % 360) + 360) % 360;
}

/** Real Google Maps surface. Activated by EXPO_PUBLIC_GOOGLE_MAPS_API_KEY. */
export function GoogleMapView({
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
  cameraDuration = 900,
  recenterToken = 0,
  zoom = NAV_ZOOM,
  lookAheadMeters = LOOK_AHEAD_METERS,
  allowRotation = false,
  northLocked = false,
  snapped = false,
  onLongPress,
  onMapTap,
  onUserGesture,
  onRotationGesture,
}: Props) {
  const { colors, map, mode: themeMode } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  const style = useMemo(() => (themeMode === 'dark' ? DARK_STYLE : LIGHT_STYLE), [themeMode]);

  useEffect(() => {
    if (mode !== 'idle' || !follow || !current) return;
    const hasSignal = (current.speed ?? 0) > 1 || (heading ?? 0) !== 0;
    const bearing = northLocked ? 0 : hasSignal ? normalizeBearing(heading ?? current.heading ?? 0) : 0;
    mapRef.current?.animateCamera(
      { center: current, heading: bearing, pitch: 0, zoom: IDLE_ZOOM },
      { duration: 500 },
    );
  }, [current, follow, heading, mode, northLocked, recenterToken]);

  useEffect(() => {
    if (mode !== 'preview' || route.length < 2) return;
    mapRef.current?.fitToCoordinates(route, {
      edgePadding: { top: 130, right: 40, bottom: 150, left: 40 },
      animated: true,
    });
  }, [mode, route]);

  useEffect(() => {
    if (mode !== 'complete') return;
    const points = [current, destination].filter((p): p is LatLng => !!p);
    if (points.length === 0) return;
    mapRef.current?.fitToCoordinates(points, {
      edgePadding: { top: 140, right: 48, bottom: 170, left: 48 },
      animated: true,
    });
  }, [current, destination, mode]);

  useEffect(() => {
    if (mode !== 'active' || !follow || !current) return;
    const bearing = normalizeBearing(heading ?? current.heading ?? 0);
    const center = offsetCoordinate(current, bearing, lookAheadMeters);
    mapRef.current?.animateCamera(
      { center, heading: bearing, pitch: NAV_PITCH, zoom },
      { duration: cameraDuration },
    );
  }, [cameraDuration, current, follow, heading, lookAheadMeters, mode, recenterToken, zoom]);

  const initial = current
    ? { latitude: current.latitude, longitude: current.longitude, latitudeDelta: IDLE_DELTA, longitudeDelta: IDLE_DELTA }
    : INITIAL_REGION;
  const isActive = mode === 'active';
  const detectManualRotation = () => {
    if (!onRotationGesture) return;
    mapRef.current
      ?.getCamera()
      .then((camera) => {
        if (Math.abs(angleFromNorth(camera.heading)) > 3) onRotationGesture();
      })
      .catch(() => undefined);
  };
  const pinCoordinate = pendingPin ?? destination;
  const hasSplitRoute = traveledRoute.length > 1 || remainingRoute.length > 1;
  const visibleRemaining = hasSplitRoute ? remainingRoute : route;
  const riderHeading = normalizeBearing(heading ?? current?.heading ?? 0);
  const haloRadius = isActive ? accuracyHaloRadius(current?.accuracy) : 0;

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
      rotateEnabled={isActive || allowRotation}
      pitchEnabled={isActive}
      scrollDuringRotateOrZoomEnabled
      onPanDrag={() => onUserGesture?.()}
      onPress={(event) => onMapTap?.(event.nativeEvent.coordinate)}
      onPoiClick={(event) => onMapTap?.(event.nativeEvent.coordinate, event.nativeEvent.name)}
      onLongPress={(event) => onLongPress?.(event.nativeEvent.coordinate)}
      onRegionChange={(_, details) => {
        if (details.isGesture) onUserGesture?.();
      }}
      onRegionChangeComplete={(_, details) => {
        if (details.isGesture) detectManualRotation();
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
      {pinCoordinate && arrivedPin && (
        <Marker coordinate={pinCoordinate} anchor={{ x: 0.5, y: 0.5 }} title="Destination">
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
      {pinCoordinate && !arrivedPin && (
        <Marker coordinate={pinCoordinate} anchor={{ x: 0.5, y: 1 }} title="Destination">
          <MaterialIcons
            name="place"
            size={36}
            color={colors.error}
            style={{ textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}
          />
        </Marker>
      )}
      {current && !isActive && (
        <Marker coordinate={current} anchor={{ x: 0.5, y: 0.5 }} title="You">
          <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ position: 'absolute', width: 36, height: 36, borderRadius: 18, backgroundColor: map.puckHalo, opacity: 0.25 }} />
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: map.puckHalo,
                borderWidth: 3,
                borderColor: '#FFFFFF',
              }}
            />
          </View>
        </Marker>
      )}
      {isActive && current && haloRadius > 0 && (
        <Circle
          center={current}
          radius={haloRadius}
          fillColor={`${map.puckHalo}${snapped ? '0C' : '24'}`}
          strokeColor={`${map.puckHalo}${snapped ? '18' : '40'}`}
          strokeWidth={1}
        />
      )}
      {isActive && current && (
        <Marker coordinate={current} anchor={{ x: 0.5, y: 0.5 }} title="You">
          <RiderPuck heading={riderHeading} zoom={zoom} />
        </Marker>
      )}
    </MapView>
  );
}

// Targeted styling keeps building footprints distinct from land/roads instead
// of flattening every geometry layer into one color.
const DARK_STYLE = [
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#0F1419' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#161D26' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2B3542' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3B4A5E' }] },
  { featureType: 'building', elementType: 'geometry', stylers: [{ color: '#1E2733' }] },
  { featureType: 'building', elementType: 'geometry.stroke', stylers: [{ color: '#334155' }] },
  { featureType: 'all', elementType: 'labels.text.fill', stylers: [{ color: '#94A3B8' }] },
  { featureType: 'all', elementType: 'labels.text.stroke', stylers: [{ color: '#0F1419' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', elementType: 'labels', stylers: [{ visibility: 'off' }] },
];

const LIGHT_STYLE = [
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#EAF0F6' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#D6E3F7' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'building', elementType: 'geometry', stylers: [{ color: '#E2E8F0' }] },
  { featureType: 'building', elementType: 'geometry.stroke', stylers: [{ color: '#CBD5E1' }] },
  { featureType: 'all', elementType: 'labels.text.fill', stylers: [{ color: '#475569' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
];
