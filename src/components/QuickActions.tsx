import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  onWhereTo: () => void;
  onHome: () => void;
  onWork: () => void;
  onCall: () => void;
  homeLabel?: string;
  workLabel?: string;
};

export function QuickActions({ focus, onWhereTo, onHome, onWork, onCall, homeLabel = 'Home', workLabel = 'Work' }: Props) {
  const { colors } = useTheme();

  const action = (
    id: string,
    label: string,
    icon: keyof typeof MaterialIcons.glyphMap,
    iconColor: string,
    background: string,
    border: string,
    textColor: string,
    onPress: () => void,
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        flex: 1,
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.lg,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.md,
        backgroundColor: background,
        borderColor: border,
        borderRadius: radius.lg,
      }}
    >
      <MaterialIcons name={icon} size={26} color={iconColor} />
      <Text style={[type.titleLg, { color: textColor }]}>{label}</Text>
    </Focusable>
  );

  return (
    <View
      style={{
        flex: 1,
        minHeight: 168,
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.sm,
        flexDirection: 'column',
        gap: spacing.sm,
      }}
    >
      <View style={{ flex: 1, flexDirection: 'row', gap: spacing.sm }}>
        {action('where-to', 'Where to?', 'search', colors.onSuccess, colors.success, colors.success, colors.onSuccess, onWhereTo)}
        {action('home', homeLabel, 'home', colors.secondary, colors.surfaceContainerHigh, colors.outlineVariant, colors.onSurface, onHome)}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', gap: spacing.sm }}>
        {action('work', workLabel, 'work', colors.primary, colors.surfaceContainerHigh, colors.outlineVariant, colors.onSurface, onWork)}
        {action('call', 'Call Alex', 'call', colors.success, colors.surfaceContainerHigh, colors.outlineVariant, colors.onSurface, onCall)}
      </View>
    </View>
  );
}
