import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import type { RouteStep } from '../services/routing';
import { formatDistance } from '../services/routing';
import { radius, spacing, type, useTheme } from '../theme/tokens';

type Props = {
  step: RouteStep | null;
  destination: string;
  units: 'US' | 'METRIC';
};

export function NavBanner({ step, destination, units }: Props) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.sm,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: radius.md,
          backgroundColor: colors.primaryContainer,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons name="merge" size={24} color={colors.onPrimaryContainer} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
          <Text style={[type.headlineMd, { color: colors.onSurface }]}>
            {step ? formatDistance(step.distanceMeters, units) : '—'}
          </Text>
          {!!step?.road && <Text style={[type.monoSml, { color: colors.primary }]} numberOfLines={1}>{step.road}</Text>}
        </View>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
          {step?.instruction ?? `Route to ${destination}`}
        </Text>
      </View>
    </View>
  );
}
