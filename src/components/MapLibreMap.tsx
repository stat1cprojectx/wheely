import MaterialIcons from '@expo/vector-icons/MaterialIcons';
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
import { NAV_PITCH, accuracyHaloRadius, angleFromNorth } from '../services/camera';
import type { LatLng } from '../services/location';
import { offsetCoordinate } from '../services/routing';
import { useTheme, logoLift } from '../theme/tokens';
import { RiderPuck } from './RiderPuck';

export type MapMode = 'idle' | 'preview' | 'active' | 'complete';

type Props = {
  mode: MapMode;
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

const DEFAULT_CENTER: LngLat = [-122.39, 37.792];
const LOOK_AHEAD_METERS = 55;
const NAV_ZOOM = 18;
const IDLE_ZOOM = 18;

function normalizeBearing(value: number) {
  return ((value % 360) + 360) % 360;
}

function lineFeatures(coordinates: LatLng[]) {
  return coordinates.length > 1
    ? [
        {
          type: 'Feature' as const,
          properties: {},
          geometry: {
            type: 'LineString' as const,
            coordinates: coordinates.map(
              (point) => [point.longitude, point.latitude] as [number, number],
            ),
          },
        },
      ]
    : [];
}

function poiNameFromFeatures(features: GeoJSON.Feature[] | undefined): string | undefined {
  for (const feature of features ?? []) {
    const props = feature.properties as Record<string, unknown> | null | undefined;
    if (!props || (!props.class && !props.subclass && !props.type)) continue;
    const name = props.name ?? props['name:en'];
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  return undefined;
}

function accuracyRing(center: LatLng, radiusMeters: number): [number, number][] {
  const steps = 24;
  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i += 1) {
    const point = offsetCoordinate(center, (i * 360) / steps, radiusMeters);
    ring.push([point.longitude, point.latitude]);
  }
  ring.push(ring[0]);
  return ring;
}

function pointsBounds(points: LatLng[]): LngLatBounds | null {
  if (points.length === 0) return null;
  const longitudes = points.map((point) => point.longitude);
  const latitudes = points.map((point) => point.latitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}

/** OpenStreetMap vector basemap via OpenFreeMap — no API key, no Google. */
export function MapLibreMap({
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
  const cameraRef = useRef<CameraRef>(null);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [cameraBearing, setCameraBearing] = useState(0);
  const styleUrl =
    themeMode === 'dark'
      ? 'https://tiles.openfreemap.org/styles/dark'
      : 'https://tiles.openfreemap.org/styles/positron';

  const initialCenter: LngLat = current
    ? [current.longitude, current.latitude]
    : DEFAULT_CENTER;
  const isActive = mode === 'active';
  const pinCoordinate = pendingPin ?? destination;
  const hasSplitRoute = traveledRoute.length > 1 || remainingRoute.length > 1;
  const visibleRemaining = hasSplitRoute ? remainingRoute : route;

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
    () => ({ type: 'FeatureCollection', features: lineFeatures(visibleRemaining) }),
    [visibleRemaining],
  );

  const traveledData = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(
    () => ({ type: 'FeatureCollection', features: lineFeatures(traveledRoute) }),
    [traveledRoute],
  );

  const remainingData = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(
    () => ({ type: 'FeatureCollection', features: lineFeatures(remainingRoute) }),
    [remainingRoute],
  );

  const riderHeading = normalizeBearing(heading ?? current?.heading ?? 0);
  const haloRadius = isActive ? accuracyHaloRadius(current?.accuracy) : 0;
  const accuracyData = useMemo<GeoJSON.FeatureCollection<GeoJSON.Polygon>>(
    () => ({
      type: 'FeatureCollection',
      features:
        current && haloRadius > 0
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'Polygon', coordinates: [accuracyRing(current, haloRadius)] },
              },
            ]
          : [],
    }),
    [current, haloRadius],
  );

  // Idle: rider centered, rotated to device/route heading once one is available.
  // North lock pins bearing to 0 while still following the rider.
  useEffect(() => {
    if (!styleLoaded || mode !== 'idle' || !follow || !current) return;
    const hasSignal = (current.speed ?? 0) > 1 || (heading ?? 0) !== 0;
    const bearing = northLocked ? 0 : hasSignal ? normalizeBearing(heading ?? current.heading ?? 0) : 0;
    cameraRef.current?.easeTo({
      center: [current.longitude, current.latitude],
      zoom: IDLE_ZOOM,
      bearing,
      pitch: 0,
      duration: 500,
      padding: { top: 0, right: 0, bottom: coveredBottom, left: 0 },
    });
  }, [coveredBottom, current, follow, heading, mode, northLocked, recenterToken, styleLoaded]);

  // Preview: frame the whole OSRM route before START.
  useEffect(() => {
    if (!styleLoaded || mode !== 'preview' || !routeBounds) return;
    cameraRef.current?.fitBounds(routeBounds, {
      padding: { top: 130, right: 40, bottom: 150 + coveredBottom, left: 40 },
      duration: cameraDuration,
    });
  }, [cameraDuration, coveredBottom, mode, routeBounds, styleLoaded]);

  // Complete: frame the destination pin and the road rider together.
  const completeBounds = useMemo(
    () =>
      pointsBounds(
        [current, destination].filter((point): point is LatLng => !!point),
      ),
    [current, destination],
  );
  useEffect(() => {
    if (!styleLoaded || mode !== 'complete' || !completeBounds) return;
    cameraRef.current?.fitBounds(completeBounds, {
      padding: { top: 140, right: 48, bottom: 170 + coveredBottom, left: 48 },
      duration: cameraDuration,
    });
  }, [cameraDuration, completeBounds, coveredBottom, mode, styleLoaded]);

  // Active: pitch/rotate and bias the center ahead so the road is visible.
  useEffect(() => {
    if (!styleLoaded || mode !== 'active' || !follow || !current) return;
    const bearing = normalizeBearing(heading ?? current.heading ?? 0);
    const center = offsetCoordinate(current, bearing, lookAheadMeters);
    cameraRef.current?.easeTo({
      center: [center.longitude, center.latitude],
      zoom,
      bearing,
      pitch,
      duration: cameraDuration,
      padding: { top: 0, right: 0, bottom: coveredBottom, left: 0 },
    });
  }, [cameraDuration, coveredBottom, current, follow, heading, lookAheadMeters, mode, pitch, recenterToken, styleLoaded, zoom]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        mapStyle={styleUrl}
        style={StyleSheet.absoluteFill}
        compass={false}
        attributionPosition={{ bottom: coveredBottom + logoLift, left: 4 }}
        tintColor={colors.onSurfaceVariant}
        touchRotate={isActive || allowRotation}
        touchPitch={isActive}
        onWillStartLoadingMap={() => setStyleLoaded(false)}
        onDidFinishLoadingMap={() => setStyleLoaded(true)}
        onPress={(event) => {
          const native = event.nativeEvent;
          const features = 'features' in native ? native.features : undefined;
          onMapTap?.(
            { longitude: native.lngLat[0], latitude: native.lngLat[1] },
            poiNameFromFeatures(features),
          );
        }}
        onLongPress={(event) =>
          onLongPress?.({
            longitude: event.nativeEvent.lngLat[0],
            latitude: event.nativeEvent.lngLat[1],
          })
        }
        onRegionDidChange={(event) => setCameraBearing(Math.round(event.nativeEvent.bearing))}
        onRegionIsChanging={(event) => {
          setCameraBearing(Math.round(event.nativeEvent.bearing));
          if (!event.nativeEvent.userInteraction) return;
          onUserGesture?.();
          if (onRotationGesture && Math.abs(angleFromNorth(event.nativeEvent.bearing)) > 3) {
            onRotationGesture();
          }
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: initialCenter, zoom: IDLE_ZOOM, bearing: 0, pitch: 0 }}
        />
        {hasSplitRoute ? (
          <>
            {traveledData.features.length > 0 && (
              <GeoJSONSource id="wheely-route-traveled" data={traveledData}>
                <Layer
                  id="wheely-route-traveled-halo"
                  type="line"
                  source="wheely-route-traveled"
                  paint={{ 'line-color': map.routeTraveledHalo, 'line-width': 8 }}
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                />
                <Layer
                  id="wheely-route-traveled-line"
                  type="line"
                  source="wheely-route-traveled"
                  paint={{ 'line-color': map.routeTraveled, 'line-width': 4 }}
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                />
              </GeoJSONSource>
            )}
            {remainingData.features.length > 0 && (
              <GeoJSONSource id="wheely-route-remaining" data={remainingData}>
                <Layer
                  id="wheely-route-remaining-halo"
                  type="line"
                  source="wheely-route-remaining"
                  paint={{ 'line-color': map.routeHalo, 'line-width': 10 }}
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                />
                <Layer
                  id="wheely-route-remaining-line"
                  type="line"
                  source="wheely-route-remaining"
                  paint={{ 'line-color': map.route, 'line-width': 6 }}
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                />
              </GeoJSONSource>
            )}
          </>
        ) : (
          routeData.features.length > 0 && (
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
          )
        )}
        {accuracyData.features.length > 0 && (
          <GeoJSONSource id="wheely-rider-accuracy" data={accuracyData}>
            <Layer
              id="wheely-rider-accuracy-fill"
              type="fill"
              source="wheely-rider-accuracy"
              paint={{ 'fill-color': map.puckHalo, 'fill-opacity': snapped ? 0.06 : 0.14 }}
            />
            <Layer
              id="wheely-rider-accuracy-outline"
              type="line"
              source="wheely-rider-accuracy"
              paint={{ 'line-color': map.puckHalo, 'line-opacity': snapped ? 0.12 : 0.25, 'line-width': 1 }}
            />
          </GeoJSONSource>
        )}
        {isActive && current && (
          <Marker id="wheely-rider-active" lngLat={[current.longitude, current.latitude]} anchor="center">
            <RiderPuck heading={riderHeading - cameraBearing} zoom={zoom} />
          </Marker>
        )}
        {pinCoordinate && arrivedPin && (
          <Marker id="wheely-destination" lngLat={[pinCoordinate.longitude, pinCoordinate.latitude]} anchor="center">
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
          <Marker id="wheely-destination" lngLat={[pinCoordinate.longitude, pinCoordinate.latitude]} anchor="bottom">
            <MaterialIcons
              name="place"
              size={36}
              color={colors.error}
              style={{ textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}
            />
          </Marker>
        )}
        {current && !isActive && (
          <Marker id="wheely-rider" lngLat={[current.longitude, current.latitude]} anchor="center">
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
      </Map>
    </View>
  );
}
