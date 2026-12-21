import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  variant?: 'compact' | 'full' | 'active';
  playing: boolean;
  onTogglePlay: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
};

function Artwork() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 56,
        height: 56,
        borderRadius: radius.md,
        backgroundColor: colors.primaryContainer,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <MaterialIcons name="graphic-eq" size={28} color={colors.onPrimaryContainer} />
    </View>
  );
}

export function MediaCard({ focus, variant = 'compact', playing, onTogglePlay, onPrevious, onNext }: Props) {
  const { colors } = useTheme();

  if (variant === 'compact') {
    return (
      <View
        style={{
          borderRadius: radius.xl,
          backgroundColor: colors.surfaceContainer,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          padding: spacing.md,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>Recent media • Spotify</Text>
          <MaterialIcons name="graphic-eq" size={18} color={colors.onSurfaceVariant} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm }}>
          <Artwork />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={1}>Everything In Its Right Place</Text>
            <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>Radiohead</Text>
          </View>
          <Focusable
            id="play"
            focus={focus}
            onPress={onTogglePlay}
            accessibilityLabel={playing ? 'Pause' : 'Play'}
            radius={radius.full}
            style={{
              width: 60,
              height: 60,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.primary,
              borderColor: colors.primary,
            }}
          >
            <MaterialIcons name={playing ? 'pause' : 'play-arrow'} size={32} color={colors.onPrimary} />
          </Focusable>
        </View>
      </View>
    );
  }

  if (variant === 'active') {
    return (
      <View
        style={{
          borderRadius: radius.lg,
          backgroundColor: colors.surfaceContainer,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
            Recent media • Spotify
          </Text>
          <Text style={[type.bodyMd, { color: colors.onSurface }]} numberOfLines={1}>
            Everything In Its Right Place
          </Text>
          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
            Radiohead
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Focusable
            id="prev"
            focus={focus}
            onPress={onPrevious}
            accessibilityLabel="Previous track"
            radius={radius.full}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainerHigh, borderColor: colors.outlineVariant }}
          >
            <MaterialIcons name="skip-previous" size={20} color={colors.onSurface} />
          </Focusable>
          <Focusable
            id="play"
            focus={focus}
            onPress={onTogglePlay}
            accessibilityLabel={playing ? 'Pause' : 'Play'}
            radius={radius.full}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderColor: colors.primary }}
          >
            <MaterialIcons name={playing ? 'pause' : 'play-arrow'} size={24} color={colors.onPrimary} />
          </Focusable>
          <Focusable
            id="next"
            focus={focus}
            onPress={onNext}
            accessibilityLabel="Next track"
            radius={radius.full}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainerHigh, borderColor: colors.outlineVariant }}
          >
            <MaterialIcons name="skip-next" size={20} color={colors.onSurface} />
          </Focusable>
        </View>
      </View>
    );
  }

  return (
    <View
      style={{
        borderRadius: radius.xl,
        backgroundColor: colors.surfaceContainer,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.lg,
        gap: spacing.lg,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Artwork />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={1}>Everything In Its Right Place</Text>
          <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>Radiohead</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xl }}>
        <Focusable
          id="prev"
          focus={focus}
          onPress={onPrevious}
          accessibilityLabel="Previous track"
          radius={radius.full}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainerHigh, borderColor: colors.outlineVariant }}
        >
          <MaterialIcons name="skip-previous" size={26} color={colors.onSurface} />
        </Focusable>
        <Focusable
          id="play"
          focus={focus}
          onPress={onTogglePlay}
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          radius={radius.full}
          style={{ width: 58, height: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderColor: colors.primary }}
        >
          <MaterialIcons name={playing ? 'pause' : 'play-arrow'} size={32} color={colors.onPrimary} />
        </Focusable>
        <Focusable
          id="next"
          focus={focus}
          onPress={onNext}
          accessibilityLabel="Next track"
          radius={radius.full}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainerHigh, borderColor: colors.outlineVariant }}
        >
          <MaterialIcons name="skip-next" size={26} color={colors.onSurface} />
        </Focusable>
      </View>
    </View>
  );
}
