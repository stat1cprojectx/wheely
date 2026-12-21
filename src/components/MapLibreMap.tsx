import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type CameraRef,
  type LngLat,
  type LngLatBounds,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LatLng } from '../services/location';
import { bearingBetween, offsetCoordinate } from '../services/routing';
import { useTheme } from '../theme/tokens';

export type MapMode = 'idle' | 'preview' | 'active';

type Props = {
  mode: MapMode;
  current?: LatLng | null;
  destination?: LatLng | null;
  route?: LatLng[];
  follow?: boolean;
  heading?: number | null;
  cameraDuration?: number;
  onUserGesture?: () => void;
};

const DEFAULT_CENTER: LngLat = [-122.39, 37.792];
const LOOK_AHEAD_METERS = 55;
const NAV_PITCH = 52;
const NAV_ZOOM = 18;
const IDLE_ZOOM = 15;

function normalizeBearing(value: number) {
  return ((value % 360) + 360) % 360;
}

/** OpenStreetMap vector basemap via OpenFreeMap — no API key, no Google. */
export function MapLibreMap({
  mode,
  current = null,
  destination = null,
  route = [],
  follow = false,
  heading = 0,
  cameraDuration = 900,
  onUserGesture,
}: Props) {
  const { colors, map, mode: themeMode } = useTheme();
  const cameraRef = useRef<CameraRef>(null);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const styleUrl =
    themeMode === 'dark'
      ? 'https://tiles.openfreemap.org/styles/dark'
      : 'https://tiles.openfreemap.org/styles/positron';

  const initialCenter: LngLat = current
    ? [current.longitude, current.latitude]
    : DEFAULT_CENTER;

  const routeBounds = useMemo<LngLatBounds | null>(() => {
    if (route.length < 2) return null;
    const longitudes = route.map((point) => point.longitude);
    const latitudes = route.map((point) => point.latitude);
    return [
      Math.min(...longitudes),
      Math.min(...latitudes),
      Math.max(...longitudes),
      Math.max(...latitudes),
    ];
  }, [route]);

  const routeData = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(
    () => ({
      type: 'FeatureCollection',
      features:
        route.length > 1
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: route.map((point) => [point.longitude, point.latitude] as [number, number]),
                },
              },
            ]
          : [],
    }),
    [route],
  );

  // Idle: rider centered, rotated to device/route heading once one is available.
  useEffect(() => {
    if (!styleLoaded || mode !== 'idle' || !follow || !current) return;
    const hasSignal = (current.speed ?? 0) > 1 || (heading ?? 0) !== 0;
    const bearing = hasSignal ? normalizeBearing(heading ?? current.heading ?? 0) : 0;
    cameraRef.current?.easeTo({
      center: [current.longitude, current.latitude],
      zoom: IDLE_ZOOM,
      bearing,
      pitch: 0,
      duration: 500,
    });
  }, [current, follow, heading, mode, styleLoaded]);

  // Preview: frame the whole OSRM route before START.
  useEffect(() => {
    if (!styleLoaded || mode !== 'preview' || !routeBounds) return;
    cameraRef.current?.fitBounds(routeBounds, {
      padding: { top: 130, right: 40, bottom: 150, left: 40 },
      duration: cameraDuration,
    });
  }, [cameraDuration, mode, routeBounds, styleLoaded]);

  // Active: pitch/rotate and bias the center ahead so the road is visible.
  useEffect(() => {
    if (!styleLoaded || mode !== 'active' || !follow || !current) return;
    const bearing = normalizeBearing(heading ?? current.heading ?? 0);
    const center = offsetCoordinate(current, bearing, LOOK_AHEAD_METERS);
    cameraRef.current?.easeTo({
      center: [center.longitude, center.latitude],
      zoom: NAV_ZOOM,
      bearing,
      pitch: NAV_PITCH,
      duration: cameraDuration,
    });
  }, [cameraDuration, current, follow, heading, mode, styleLoaded]);

  const isActive = mode === 'active';

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        mapStyle={styleUrl}
        style={StyleSheet.absoluteFill}
        compass={false}
        attributionPosition={{ bottom: 4, left: 4 }}
        tintColor={colors.onSurfaceVariant}
        touchRotate={isActive}
        touchPitch={isActive}
        onWillStartLoadingMap={() => setStyleLoaded(false)}
        onDidFinishLoadingMap={() => setStyleLoaded(true)}
        onRegionIsChanging={(event) => {
          if (event.nativeEvent.userInteraction) onUserGesture?.();
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: initialCenter, zoom: IDLE_ZOOM, bearing: 0, pitch: 0 }}
        />
        {route.length > 1 && (
          <GeoJSONSource id="wheely-route" data={routeData}>
            <Layer
              id="wheely-route-halo"
              type="line"
              source="wheely-route"
              paint={{ 'line-color': map.routeHalo, 'line-width': 10 }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
            <Layer
              id="wheely-route-line"
              type="line"
              source="wheely-route"
              paint={{ 'line-color': map.route, 'line-width': 6 }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
          </GeoJSONSource>
        )}
        {destination && (
          <Marker id="wheely-destination" lngLat={[destination.longitude, destination.latitude]} anchor="center">
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                backgroundColor: colors.primary,
                borderWidth: 3,
                borderColor: colors.onPrimary,
              }}
            />
          </Marker>
        )}
        {current && (
          <Marker id="wheely-rider" lngLat={[current.longitude, current.latitude]} anchor="center">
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
      </Map>
    </View>
  );
}
