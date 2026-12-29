import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

export type MenuRowProps = {
  id: string;
  focus: FocusApi;
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  iconSize?: number;
  title: string;
  titleLines?: number;
  subtitle: string;
  trailingIcon?: keyof typeof MaterialIcons.glyphMap;
  trailingColor: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Card used by the More and Recent Contacts menus, styled after design/more_menu. */
export function MenuRow({
  id,
  focus,
  icon,
  iconColor,
  iconSize = 52,
  title,
  titleLines = 2,
  subtitle,
  trailingIcon = 'chevron-right',
  trailingColor,
  onPress,
  style,
}: MenuRowProps) {
  const { colors } = useTheme();
  return (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={`${title}. ${subtitle}`}
      radius={radius.xl}
      style={[
        {
          flex: 1,
          minHeight: 64,
          maxHeight: 112,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          padding: spacing.md,
          paddingRight: spacing.lg,
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.outlineVariant,
        },
        style,
      ]}
    >
      <View
        style={{
          alignSelf: 'stretch',
          aspectRatio: 1,
          borderRadius: radius.lg,
          backgroundColor: colors.surfaceContainerHigh,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons name={icon} size={iconSize} color={iconColor} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={titleLines}>{title}</Text>
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{subtitle}</Text>
      </View>
      <MaterialIcons name={trailingIcon} size={trailingIcon === 'chevron-right' ? 42 : 32} color={trailingColor} />
    </Focusable>
  );
}
