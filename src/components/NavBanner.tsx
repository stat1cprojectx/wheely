import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import { formatDistance, type RouteStep } from '../services/routing';
import { turnIcon } from '../services/turnIcon';
import { radius, spacing, type, useTheme } from '../theme/tokens';

type Props = {
  step: RouteStep | null;
  distanceToTurn: number;
  destination: string;
  units: 'US' | 'METRIC';
};

export function NavBanner({ step, distanceToTurn, destination, units }: Props) {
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
          width: 44,
          height: 44,
          borderRadius: radius.md,
          backgroundColor: colors.primaryContainer,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons name={turnIcon(step?.maneuver)} size={26} color={colors.onPrimaryContainer} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
          <Text style={[type.headlineMd, { color: colors.onSurface }]}>
            {formatDistance(distanceToTurn, units)}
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
