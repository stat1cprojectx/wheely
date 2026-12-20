import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

export function BackDock({ focus, onBack }: { focus: FocusApi; onBack: () => void }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.sm,
      }}
    >
      <Focusable
        id="go-back"
        focus={focus}
        onPress={onBack}
        style={{
          minHeight: 56,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.md,
          backgroundColor: colors.surfaceContainerHigh,
          borderColor: colors.outlineVariant,
        }}
      >
        <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
        <Text style={[type.titleLg, { color: colors.onSurface }]}>Go Back</Text>
      </Focusable>
    </View>
  );
}
