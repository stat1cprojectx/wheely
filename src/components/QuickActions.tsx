import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  id: string;
  focus: FocusApi;
  label: string;
  subtitle: string;
  /** Place names use the mono face. */
  mono?: boolean;
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  /** Defaults to the raised surface colour. */
  tileColor?: string;
  iconSize?: number;
  /** Long place names are cut to one line so the card keeps its height. */
  labelLines?: number;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Large card with a square icon tile, used by the main menu and the search screen. */
export function ShortcutCard({
  id,
  focus,
  label,
  subtitle,
  mono = false,
  icon,
  iconColor,
  tileColor,
  iconSize = 52,
  labelLines = 2,
  onPress,
  style,
}: Props) {
  const { colors } = useTheme();
  return (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={label}
      style={[
        {
          borderRadius: radius.xl,
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.outlineVariant,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          padding: spacing.sm,
          paddingRight: spacing.lg,
        },
        style,
      ]}
    >
      <View
        style={{
          alignSelf: 'stretch',
          aspectRatio: 1,
          borderRadius: radius.lg,
          backgroundColor: tileColor ?? colors.surfaceContainerHigh,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons name={icon} size={iconSize} color={iconColor} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={labelLines}>{label}</Text>
        <Text style={[mono ? type.monoMd : type.bodyMd, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </Focusable>
  );
}
