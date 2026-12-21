import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, UrlTile, type Region } from 'react-native-maps';
import type { LatLng } from '../services/location';
import { bearingBetween, offsetCoordinate } from '../services/routing';
import { useTheme } from '../theme/tokens';

export type MapMode = 'idle' | 'preview' | 'active';

type Props = {
  mode: MapMode;
  current: LatLng | null;
  destination?: LatLng | null;
  route?: LatLng[];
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
  route = [],
  follow = false,
  heading = 0,
  cameraDuration = 900,
  onUserGesture,
}: Props) {
  const { colors, map, mode: themeMode } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  const lastHeadingRef = useRef(0);
  const tileUrl = useMemo(
    () =>
      themeMode === 'dark'
        ? 'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
        : 'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
    [themeMode],
  );

  // Idle: keep the rider centered. Rotate the map to device/route heading so
  // it is not static, but keep north-up until we have a real signal.
  useEffect(() => {
    if (mode !== 'idle' || !follow || !current) return;
    const hasSignal = (current.speed ?? 0) > 1 || (heading ?? 0) !== 0;
    const bearing = hasSignal ? normalizeBearing(heading ?? current.heading ?? 0) : 0;
    if (hasSignal) lastHeadingRef.current = bearing;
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
        {route.length > 1 && (
          <>
            <Polyline coordinates={route} strokeWidth={10} strokeColor={map.routeHalo} />
            <Polyline coordinates={route} strokeWidth={6} strokeColor={map.route} />
          </>
        )}
        {destination && (
          <Marker coordinate={destination} pinColor={colors.primary} title="Destination" />
        )}
        {current && (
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
      </MapView>
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, bottom: 2, zIndex: 2 }}>
        <Text style={{ color: colors.onSurfaceVariant, fontSize: 8, opacity: 0.55 }}>
          © OpenStreetMap contributors · © CARTO
        </Text>
      </View>
    </View>
  );
}
