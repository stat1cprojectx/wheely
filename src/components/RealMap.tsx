import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polygon, Polyline, UrlTile, type Region } from 'react-native-maps';
import type { LatLng } from '../services/location';
import { bearingBetween, createRiderArrowRing, offsetCoordinate } from '../services/routing';
import { useTheme } from '../theme/tokens';

export type MapMode = 'idle' | 'preview' | 'active' | 'complete';

type Props = {
  mode: MapMode;
  current: LatLng | null;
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

const DEFAULT_REGION: Region = {
  latitude: 37.792,
  longitude: -122.39,
  latitudeDelta: 0.045,
  longitudeDelta: 0.03,
};

const LOOK_AHEAD_METERS = 55;
const NAV_PITCH = 52;
const NAV_ZOOM = 18;

function normalizeBearing(value: number) {
  return ((value % 360) + 360) % 360;
}

export function RealMap({
  mode,
  current,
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
  const { colors, map } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  // Keyless OpenStreetMap.de raster tiles: Expo Go fallback (MapLibre needs a dev build).
  const tileUrl = 'https://tile.openstreetmap.de/{z}/{x}/{y}.png';

  // Idle: keep the rider centered. Rotate the map to device/route heading so
  // it is not static, but keep north-up until we have a real signal.
  useEffect(() => {
    if (mode !== 'idle' || !follow || !current) return;
    const hasSignal = (current.speed ?? 0) > 1 || (heading ?? 0) !== 0;
    const bearing = hasSignal ? normalizeBearing(heading ?? current.heading ?? 0) : 0;
    mapRef.current?.animateCamera({ center: current, heading: bearing, pitch: 0, zoom: 15 }, { duration: 500 });
  }, [current, follow, heading, mode]);

  // Preview: frame the whole route before START.
  useEffect(() => {
    if (mode !== 'preview' || route.length < 2) return;
    mapRef.current?.fitToCoordinates(route, {
      edgePadding: { top: 130, right: 40, bottom: 150, left: 40 },
      animated: true,
    });
  }, [mode, route]);

  // Complete: frame the destination pin, the road rider position, and the start
  // together so the last-mile gap is visible.
  useEffect(() => {
    if (mode !== 'complete') return;
    const points = [origin, current, destination].filter((p): p is LatLng => !!p);
    if (points.length === 0) return;
    mapRef.current?.fitToCoordinates(points, {
      edgePadding: { top: 140, right: 48, bottom: 170, left: 48 },
      animated: true,
    });
  }, [current, destination, mode, origin]);

  // Active: smooth native camera lock — GPS heading becomes map bearing,
  // the camera is pitched, and its center is biased ahead of the rider so the
  // puck sits lower-center with more road visible ahead.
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
    : DEFAULT_REGION;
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
    <View style={StyleSheet.absoluteFill}>
      <MapView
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
        rotateEnabled={isActive}
        pitchEnabled={isActive}
        scrollDuringRotateOrZoomEnabled
        onPanDrag={() => onUserGesture?.()}
        onRegionChange={(_, details) => {
          if (details.isGesture) onUserGesture?.();
        }}
      >
        <UrlTile urlTemplate={tileUrl} maximumZ={19} tileSize={256} />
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
        {origin && (
          <Marker coordinate={origin} anchor={{ x: 0.5, y: 0.5 }} title="Start">
            <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: colors.success, borderWidth: 4, borderColor: colors.onSurface }} />
          </Marker>
        )}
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
        {destination && !arrivedPin && (
          <Marker coordinate={destination} pinColor={colors.primary} title="Destination" />
        )}
        {current && !isActive && (
          <Marker coordinate={current} anchor={{ x: 0.5, y: 0.5 }} title="You">
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: map.puckHalo,
                borderWidth: 3,
                borderColor: colors.onPrimary,
              }}
            />
          </Marker>
        )}
        {riderArrow.length > 0 && (
          <Polygon
            coordinates={riderArrow}
            fillColor={map.puckHalo}
            strokeColor={map.puckRing}
            strokeWidth={2}
          />
        )}
      </MapView>
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, bottom: 2, zIndex: 2 }}>
        <Text style={{ color: colors.onSurfaceVariant, fontSize: 8, opacity: 0.55 }}>
          © OpenStreetMap contributors
        </Text>
      </View>
    </View>
  );
}
