import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import { NAV_PITCH, accuracyHaloRadius, angleFromNorth, ROAD_NAME_MIN_ZOOM, routeWidthForZoom } from '../services/camera';
import type { LatLng } from '../services/location';
import { offsetCoordinate } from '../services/routing';
import { useTheme, logoLift } from '../theme/tokens';
import { RIDER_PUCK_IMAGE } from './riderPuckImage';

export { GOOGLE_MAPS_KEY, hasGoogleKey } from '../config/maps';

const INITIAL_REGION: Region = {
  latitude: 37.792,
  longitude: -122.39,
  latitudeDelta: 0.045,
  longitudeDelta: 0.03,
};

const LOOK_AHEAD_METERS = 55;
const NAV_ZOOM = 18;
const IDLE_ZOOM = 18;
const IDLE_DELTA = 0.012;

// An empty array restores Google's default look; keep it an array (not
// undefined) so the native side actually clears the previous style. Only use
// documented feature types: one unknown type makes Google reject the whole style.
const DEFAULT_STYLE: never[] = [];
const hideLabels = (featureType: string) => ({ featureType, elementType: 'labels', stylers: [{ visibility: 'off' }] });
// A ride drops place and transit icons and names. The SDK can only hide whole
// kinds of place, not those further than some distance.
const RIDE_STYLE = [hideLabels('poi'), hideLabels('transit')];
const RIDE_STYLE_NO_ROAD_NAMES = [...RIDE_STYLE, hideLabels('road')];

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
  // The map's real zoom (pinch, route fit or follow camera), not the requested one.
  const [mapZoom, setMapZoom] = useState(NAV_ZOOM);
  const lastZoomReadRef = useRef(0);
  const readZoom = () => {
    lastZoomReadRef.current = Date.now();
    mapRef.current
      ?.getCamera()
      .then((camera) => {
        // Quarter steps: smooth enough without redrawing on every frame.
        if (typeof camera.zoom === 'number') setMapZoom(Math.round(camera.zoom * 4) / 4);
      })
      .catch(() => undefined);
  };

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
      edgePadding: { top: 130 - logoLift, right: 40, bottom: 150 - logoLift, left: 40 },
      animated: true,
    });
  }, [coveredBottom, mapReady, mode, route]);

  useEffect(() => {
    if (mode !== 'complete') return;
    const points = [current, destination].filter((p): p is LatLng => !!p);
    if (points.length === 0) return;
    mapRef.current?.fitToCoordinates(points, {
      edgePadding: { top: 140 - logoLift, right: 48, bottom: 170 - logoLift, left: 48 },
      animated: true,
    });
  }, [coveredBottom, current, destination, mapReady, mode]);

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
    : INITIAL_REGION;
  const isActive = mode === 'active';
  // Line width follows the map's zoom; road names only show while riding close
  // enough for them to fit inside the line.
  const routeWidth = routeWidthForZoom(mapZoom);
  const hideRoadNames = isActive && mapZoom < ROAD_NAME_MIN_ZOOM;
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
      onMapReady={() => setMapReady(true)}
      // Equal top and bottom lift raises the Google logo without moving the centre.
      mapPadding={{ top: logoLift, right: 0, bottom: coveredBottom + logoLift, left: 0 }}
      ref={mapRef}
      provider={PROVIDER_GOOGLE}
      style={{ flex: 1 }}
      initialRegion={initial}
      customMapStyle={hideRoadNames ? RIDE_STYLE_NO_ROAD_NAMES : isActive ? RIDE_STYLE : DEFAULT_STYLE}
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
        if (Date.now() - lastZoomReadRef.current > 200) readZoom();
      }}
      onRegionChangeComplete={(_, details) => {
        readZoom();
        if (details.isGesture) detectManualRotation();
      }}
    >
      {traveledRoute.length > 1 && (
        <>
          <Polyline coordinates={traveledRoute} strokeWidth={routeWidth + 4} strokeColor={map.routeTraveledHalo} lineCap="round" lineJoin="round" />
          <Polyline coordinates={traveledRoute} strokeWidth={routeWidth} strokeColor={map.routeTraveled} lineCap="round" lineJoin="round" />
        </>
      )}
      {visibleRemaining.length > 1 && (
        <>
          <Polyline coordinates={visibleRemaining} strokeWidth={routeWidth + (routeWidth < 12 ? 4 : 6)} strokeColor={map.routeBorder} lineCap="round" lineJoin="round" />
          <Polyline coordinates={visibleRemaining} strokeWidth={routeWidth} strokeColor={map.route} lineCap="round" lineJoin="round" />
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
  );
}
