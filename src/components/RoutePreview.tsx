import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { formatDistance, formatDuration } from '../services/routing';
import { useAppStore } from '../store/appStore';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

const ARRIVAL_METERS = 15;

type Props = {
  focus: FocusApi;
  originName: string;
  destinationName: string;
  loading?: boolean;
  durationSeconds: number;
  distanceMeters: number;
  coveredDistance: number;
  activeDistance: number;
  lastMileGap: number;
  finished?: boolean;
  /** Two-wheeler warning or backup-route label. */
  notice?: string | null;
  onChangeOrigin: () => void;
  onChangeDestination: () => void;
  onStart: () => void;
  onSearchAgain: () => void;
};

/** Shared From/To preview overlay used by both landing and navigation screens. */
export function RoutePreview({
  focus,
  originName,
  destinationName,
  loading = false,
  durationSeconds,
  distanceMeters,
  coveredDistance,
  activeDistance,
  lastMileGap,
  finished = false,
  notice,
  onChangeOrigin,
  onChangeDestination,
  onStart,
  onSearchAgain,
}: Props) {
  const { colors } = useTheme();
  const units = useAppStore((s) => s.units);
  const hasProgress = coveredDistance > ARRIVAL_METERS;

  return (
    <>
      <View
        style={{
          position: 'absolute',
          top: spacing.sm,
          left: spacing.sm,
          right: spacing.sm,
          zIndex: 10,
          borderRadius: radius.lg,
          backgroundColor: colors.surfaceContainerLow,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          padding: spacing.sm,
          gap: spacing.xs,
        }}
      >
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ width: 16, alignItems: 'center', paddingVertical: 14, gap: 4 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.success }} />
            <View style={{ flex: 1, width: 2, backgroundColor: colors.outlineVariant }} />
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.error }} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
            <Focusable
              id="change-origin"
              focus={focus}
              onPress={onChangeOrigin}
              accessibilityLabel="Change starting point"
              radius={radius.md}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46 }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>FROM</Text>
                <Text style={[type.bodyMd, { color: colors.onSurface }]} numberOfLines={1}>
                  {originName}
                </Text>
              </View>
              <MaterialIcons name="edit" size={18} color={colors.onSurfaceVariant} />
            </Focusable>
            <View style={{ height: 1, backgroundColor: colors.outlineVariant }} />
            <Focusable
              id="change-destination"
              focus={focus}
              onPress={onChangeDestination}
              accessibilityLabel="Change destination"
              radius={radius.md}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46 }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>TO</Text>
                <Text style={[type.bodyMd, { color: colors.onSurface }]} numberOfLines={1}>
                  {destinationName}
                </Text>
              </View>
              <MaterialIcons name="edit" size={18} color={colors.onSurfaceVariant} />
            </Focusable>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.outlineVariant, paddingTop: spacing.xs }}>
          <Text style={[type.monoMd, { color: colors.secondary }]}>
            {loading ? '...' : formatDuration(durationSeconds)}
          </Text>
          <Text style={{ color: colors.outline }}>•</Text>
          <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
            {formatDistance(distanceMeters, units)}
          </Text>
          {finished && (
            <>
              <Text style={{ color: colors.outline }}>•</Text>
              <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>Route complete</Text>
            </>
          )}
        </View>
        {!finished && hasProgress && (
          <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
            {formatDistance(coveredDistance, units)} covered • {formatDistance(activeDistance, units)} left
          </Text>
        )}
        {lastMileGap > 5 && (
          <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>
            Route ends at nearest road • {formatDistance(lastMileGap, units)} to pin
          </Text>
        )}
        {!!notice && <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{notice}</Text>}
      </View>

      <View style={{ position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm, zIndex: 10 }}>
        <Focusable
          id="start"
          focus={focus}
          onPress={finished ? onSearchAgain : onStart}
          accessibilityLabel={finished ? 'Search for another destination' : 'Start navigation'}
          radius={radius.lg}
          style={{
            minHeight: 64,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing.sm,
            borderRadius: radius.lg,
            backgroundColor: colors.success,
            borderColor: colors.success,
          }}
        >
          <MaterialIcons name={finished ? 'search' : 'play-arrow'} size={30} color={colors.onSuccess} />
          <Text style={[type.headlineMd, { color: colors.onSuccess }]}>
            {finished ? 'SEARCH AGAIN' : hasProgress ? 'RESUME' : 'START'}
          </Text>
        </Focusable>
      </View>
    </>
  );
}
