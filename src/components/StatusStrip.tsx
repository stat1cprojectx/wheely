import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useController } from '../input/ControllerProvider';
import { useAppStore } from '../store/appStore';
import { spacing, type, useTheme } from '../theme/tokens';

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function StatusStrip() {
  const { colors } = useTheme();
  const [now, setNow] = useState(() => new Date());
  const hidEnabled = useAppStore((s) => s.hidEnabled);
  const lastEvent = useController().lastEvent;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs, minHeight: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text style={[type.monoSml, { color: colors.onSurface }]}>{formatTime(now)}</Text>
        <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>72°F</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <MaterialIcons name="signal-cellular-alt" size={18} color={colors.onSurfaceVariant} />
        <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>5G</Text>
        <MaterialIcons
          name={hidEnabled ? 'bluetooth-connected' : 'bluetooth-disabled'}
          size={18}
          color={hidEnabled ? colors.primary : colors.outline}
        />
        <MaterialIcons name="battery-5-bar" size={18} color={colors.success} />
        {lastEvent && (
          <View
            style={{
              paddingHorizontal: spacing.xs,
              borderRadius: spacing.sm,
              backgroundColor: colors.primaryContainer,
            }}
          >
            <Text style={[type.labelSm, { color: colors.onPrimaryContainer }]}>{lastEvent}</Text>
          </View>
        )}
      </View>
    </View>
  );
}
