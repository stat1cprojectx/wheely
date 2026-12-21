import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  onHome: () => void;
  onAlex: () => void;
  onCoffee: () => void;
  onPodcasts: () => void;
  onSettings: () => void;
  homeSubtitle?: string;
};

export function AppsView({ focus, onHome, onAlex, onCoffee, onPodcasts, onSettings, homeSubtitle = 'Tap to set' }: Props) {
  const { colors } = useTheme();

  const tile = (
    id: string,
    title: string,
    subtitle: string,
    icon: keyof typeof MaterialIcons.glyphMap,
    iconColor: string,
    onPress: () => void,
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.md,
        backgroundColor: colors.surfaceContainerHigh,
        borderColor: colors.outlineVariant,
      }}
    >
      <MaterialIcons name={icon} size={24} color={iconColor} />
      <View style={{ minWidth: 0 }}>
        <Text style={[type.titleMd, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{subtitle}</Text>
      </View>
    </Focusable>
  );

  return (
    <View
      style={{
        borderRadius: radius.xl,
        backgroundColor: colors.surfaceContainer,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.md,
        gap: spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {tile('apps-home', 'Home', homeSubtitle, 'home', colors.secondary, onHome)}
        {tile('apps-alex', 'Alex', 'Recent call', 'call', colors.success, onAlex)}
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {tile('apps-coffee', 'Coffee', 'Nearby', 'local-cafe', colors.primary, onCoffee)}
        {tile('apps-podcasts', 'Podcasts', 'Resume', 'podcasts', colors.tertiary, onPodcasts)}
      </View>
      <Focusable
        id="apps-settings"
        focus={focus}
        onPress={onSettings}
        style={{
          minHeight: 56,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: spacing.md,
          backgroundColor: colors.surfaceContainerHigh,
          borderColor: colors.outlineVariant,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <MaterialIcons name="settings" size={24} color={colors.onSurfaceVariant} />
          <View>
            <Text style={[type.titleMd, { color: colors.onSurface }]}>Settings</Text>
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>Display, audio, connections</Text>
          </View>
        </View>
        <MaterialIcons name="chevron-right" size={22} color={colors.onSurfaceVariant} />
      </Focusable>
    </View>
  );
}
