import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  id: string;
  focus: FocusApi;
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  iconBackground?: string;
  title: string;
  subtitle: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  focusHint?: string;
};

export function SettingsRow({ id, focus, icon, iconColor, iconBackground, title, subtitle, right, onPress, focusHint }: Props) {
  const { colors } = useTheme();
  const active = focus.isFocused(id);

  return (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.md,
        padding: spacing.md,
        backgroundColor: colors.surfaceContainer,
        borderColor: colors.outlineVariant,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1, minWidth: 0 }}>
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: radius.md,
            backgroundColor: iconBackground ?? colors.surfaceContainerHigh,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MaterialIcons name={icon} size={30} color={iconColor} />
        </View>
        <View style={{ minWidth: 0 }}>
          <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={1}>{title}</Text>
          {typeof subtitle === 'string' ? (
            <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{subtitle}</Text>
          ) : (
            subtitle
          )}
          {active && focusHint && (
            <Text style={[type.labelSm, { color: colors.primary }]} numberOfLines={1}>{focusHint}</Text>
          )}
        </View>
      </View>
      {right}
    </Focusable>
  );
}
