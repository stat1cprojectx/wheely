import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, Polyline, UrlTile, type Region } from 'react-native-maps';
import { NAV_PITCH, accuracyHaloRadius, angleFromNorth } from '../services/camera';
import type { LatLng } from '../services/location';
import { offsetCoordinate } from '../services/routing';
import { useTheme, logoLift } from '../theme/tokens';
import { RIDER_PUCK_IMAGE } from './riderPuckImage';

export type MapMode = 'idle' | 'preview' | 'active' | 'complete';

type Props = {
  mode: MapMode;
  current: LatLng | null;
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
  /** Camera tilt while following, in degrees. */
  pitch?: number;
  allowRotation?: boolean;
  northLocked?: boolean;
  snapped?: boolean;
  coveredBottom?: number;
  onLongPress?: (coordinate: LatLng) => void;
  onMapTap?: (coordinate: LatLng, poiName?: string) => void;
  onUserGesture?: () => void;
  onRotationGesture?: () => void;
};

const DEFAULT_REGION: Region = {
  latitude: 37.792,
  longitude: -122.39,
  latitudeDelta: 0.045,
  longitudeDelta: 0.03,
};

const LOOK_AHEAD_METERS = 55;
const NAV_ZOOM = 18;
const IDLE_ZOOM = 18;
const IDLE_DELTA = 0.012;

function normalizeBearing(value: number) {
  return ((value % 360) + 360) % 360;
}

export function RealMap({
  mode,
  current,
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
  pitch = NAV_PITCH,
  allowRotation = false,
  northLocked = false,
  snapped = false,
  coveredBottom = 0,
  onLongPress,
  onMapTap,
  onUserGesture,
  onRotationGesture,
}: Props) {
  const { colors, map, mode: themeMode } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  // A route that is already there when the map is created still needs framing.
  const [mapReady, setMapReady] = useState(false);
  // Keyless OpenStreetMap.de raster tiles: Expo Go fallback (MapLibre needs a dev build).
  const tileUrl = 'https://tile.openstreetmap.de/{z}/{x}/{y}.png';

  // Idle: zoom in to the rider's street so their exact position and nearby
  // building footprints are easy to identify. North lock pins bearing to 0
  // while still following the rider; manual gestures stop following altogether.
  useEffect(() => {
    if (mode !== 'idle' || !follow || !current) return;
    const hasSignal = (current.speed ?? 0) > 1 || (heading ?? 0) !== 0;
    const bearing = northLocked ? 0 : hasSignal ? normalizeBearing(heading ?? current.heading ?? 0) : 0;
    mapRef.current?.animateCamera({ center: current, heading: bearing, pitch: 0, zoom: IDLE_ZOOM }, { duration: 500 });
  }, [current, follow, heading, mode, northLocked, recenterToken]);

  // Preview: frame the whole route before START.
  useEffect(() => {
    if (mode !== 'preview' || route.length < 2) return;
    mapRef.current?.fitToCoordinates(route, {
      edgePadding: { top: 130, right: 40, bottom: 150, left: 40 },
      animated: true,
    });
  }, [coveredBottom, mapReady, mode, route]);

  // Complete: frame the destination pin and the road rider position so the
  // last-mile gap is visible.
  useEffect(() => {
    if (mode !== 'complete') return;
    const points = [current, destination].filter((p): p is LatLng => !!p);
    if (points.length === 0) return;
    mapRef.current?.fitToCoordinates(points, {
      edgePadding: { top: 140, right: 48, bottom: 170, left: 48 },
      animated: true,
    });
  }, [coveredBottom, current, destination, mapReady, mode]);

  // Active: smooth native camera lock — GPS heading becomes map bearing,
  // the camera is pitched, and its center is biased ahead of the rider so the
  // puck sits lower-center with more road visible ahead.
  useEffect(() => {
    if (mode !== 'active' || !follow || !current) return;
    const bearing = normalizeBearing(heading ?? current.heading ?? 0);
    const center = offsetCoordinate(current, bearing, lookAheadMeters);
    mapRef.current?.animateCamera(
      { center, heading: bearing, pitch, zoom },
      { duration: cameraDuration },
    );
  }, [cameraDuration, current, follow, heading, lookAheadMeters, mode, pitch, recenterToken, zoom]);

  const initial = current
    ? { latitude: current.latitude, longitude: current.longitude, latitudeDelta: IDLE_DELTA, longitudeDelta: IDLE_DELTA }
    : DEFAULT_REGION;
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
    <View style={StyleSheet.absoluteFill}>
      <MapView
      onMapReady={() => setMapReady(true)}
      mapPadding={{ top: 0, right: 0, bottom: coveredBottom, left: 0 }}
        ref={(ref) => {
          mapRef.current = ref;
        }}
        style={StyleSheet.absoluteFill}
        initialRegion={initial}
        mapType="none"
        showsCompass={false}
        toolbarEnabled={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        rotateEnabled={isActive || allowRotation}
        pitchEnabled={isActive}
        scrollDuringRotateOrZoomEnabled
        onPanDrag={() => onUserGesture?.()}
        onPress={(event) => onMapTap?.(event.nativeEvent.coordinate)}
        onLongPress={(event) => onLongPress?.(event.nativeEvent.coordinate)}
        onRegionChange={(_, details) => {
          if (details.isGesture) onUserGesture?.();
        }}
        onRegionChangeComplete={(_, details) => {
          if (details.isGesture) detectManualRotation();
        }}
      >
        <UrlTile urlTemplate={tileUrl} maximumZ={20} maximumNativeZ={19} tileSize={256} />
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
          <Marker
            key="rider"
            coordinate={current}
            anchor={{ x: 0.5, y: 0.5 }}
            image={RIDER_PUCK_IMAGE[themeMode]}
            rotation={riderHeading}
            flat
            tappable={false}
            zIndex={10}
          />
        )}
      </MapView>
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, bottom: coveredBottom + logoLift, zIndex: 2 }}>
        <Text style={{ color: colors.onSurfaceVariant, fontSize: 8, opacity: 0.55 }}>
          © OpenStreetMap contributors
        </Text>
      </View>
    </View>
  );
}
