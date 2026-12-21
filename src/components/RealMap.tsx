import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, UrlTile, type Region } from 'react-native-maps';
import type { LatLng } from '../services/location';
import { useTheme } from '../theme/tokens';

type Props = {
  active: boolean;
  current: LatLng | null;
  destination?: LatLng | null;
  route?: LatLng[];
  follow?: boolean;
  onUserPan?: () => void;
};

const DEFAULT_REGION: Region = {
  latitude: 37.792,
  longitude: -122.39,
  latitudeDelta: 0.045,
  longitudeDelta: 0.03,
};

export function RealMap({ active, current, destination, route = [], follow = false, onUserPan }: Props) {
  const { colors, map, mode } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  const tileUrl = useMemo(
    () =>
      mode === 'dark'
        ? 'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
        : 'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
    [mode],
  );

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
    : DEFAULT_REGION;

  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={(ref) => {
          mapRef.current = ref;
        }}
        style={StyleSheet.absoluteFill}
        initialRegion={initial}
        showsCompass={false}
        toolbarEnabled={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        rotateEnabled={false}
        pitchEnabled={false}
        onPanDrag={() => onUserPan?.()}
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
