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
  homeSubtitle?: string;
  workSubtitle?: string;
  callSubtitle?: string;
  /** Which cards to render, so the call card can cover one of them. */
  show: string[];
};

type Shortcut = {
  id: string;
  label: string;
  subtitle: string;
  mono?: boolean;
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  tileColor: string;
  onPress: () => void;
};

/** Full-width stacked cards: rows of the landing's 6-row stack. */
export function QuickActions({
  focus,
  onWhereTo,
  onHome,
  onWork,
  onCall,
  homeSubtitle = 'Set Home',
  workSubtitle = 'Set Work',
  callSubtitle = 'Favourites & phone contacts',
  show,
}: Props) {
  const { colors } = useTheme();

  const shortcuts: Shortcut[] = [
    {
      id: 'where-to',
      label: 'Where to?',
      subtitle: 'Search destination',
      icon: 'search',
      iconColor: colors.onSuccess,
      tileColor: colors.success,
      onPress: onWhereTo,
    },
    {
      id: 'home',
      label: 'Home',
      subtitle: homeSubtitle,
      mono: true,
      icon: 'home',
      iconColor: colors.secondary,
      tileColor: colors.surfaceContainerHigh,
      onPress: onHome,
    },
    {
      id: 'work',
      label: 'Work',
      subtitle: workSubtitle,
      mono: true,
      icon: 'work',
      iconColor: colors.primary,
      tileColor: colors.surfaceContainerHigh,
      onPress: onWork,
    },
    {
      id: 'call',
      label: 'Call someone?',
      subtitle: callSubtitle,
      icon: 'call',
      iconColor: colors.success,
      tileColor: colors.surfaceContainerHigh,
      onPress: onCall,
    },
  ];

  return (
    <>
      {shortcuts.filter((item) => show.includes(item.id)).map((item) => (
        <Focusable
          key={item.id}
          id={item.id}
          focus={focus}
          onPress={item.onPress}
          accessibilityLabel={item.label}
          style={{
            flex: 1,
            minHeight: 52,
            borderRadius: radius.xl,
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.outlineVariant,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            padding: spacing.sm,
            paddingRight: spacing.lg,
          }}
        >
          <View
            style={{
              alignSelf: 'stretch',
              aspectRatio: 1,
              borderRadius: radius.lg,
              backgroundColor: item.tileColor,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MaterialIcons name={item.icon} size={52} color={item.iconColor} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={1}>
              {item.label}
            </Text>
            <Text
              style={[
                item.mono ? type.monoMd : type.bodyMd,
                { color: colors.onSurfaceVariant },
              ]}
              numberOfLines={1}
            >
              {item.subtitle}
            </Text>
          </View>
        </Focusable>
      ))}
    </>
  );
}
