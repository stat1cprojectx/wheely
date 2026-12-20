import { View } from 'react-native';
import { radius, useTheme } from '../theme/tokens';

export function TogglePill({ on }: { on: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 64,
        height: 36,
        borderRadius: radius.full,
        padding: 4,
        alignItems: on ? 'flex-end' : 'flex-start',
        justifyContent: 'center',
        backgroundColor: on ? colors.success : colors.surfaceContainerHighest,
      }}
    >
      <View style={{ width: 28, height: 28, borderRadius: radius.full, backgroundColor: on ? colors.onSuccess : colors.onSurfaceVariant }} />
    </View>
  );
}
