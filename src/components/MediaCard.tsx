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

function Artwork({ size = 56, iconSize = 28 }: { size?: number; iconSize?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size > 80 ? radius.lg : radius.md,
        backgroundColor: colors.primaryContainer,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <MaterialIcons name="graphic-eq" size={iconSize} color={colors.onPrimaryContainer} />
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

  // Large landing variant: fills the second of the three main sections with a
  // bigger artwork block and title while keeping the same playback controls.
  return (
    <View
      style={{
        flex: 1,
        minHeight: 168,
        borderRadius: radius.xl,
        backgroundColor: colors.surfaceContainer,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.md,
        justifyContent: 'space-between',
        gap: spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>Recent media • Spotify</Text>
        <MaterialIcons name="graphic-eq" size={18} color={colors.onSurfaceVariant} />
      </View>
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Artwork size={120} iconSize={52} />
        <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
          <Text style={[type.headlineLg, { color: colors.onSurface }]} numberOfLines={2}>
            Everything In Its Right Place
          </Text>
          <Text style={[type.titleLg, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
            Radiohead
          </Text>
        </View>
        <Focusable
          id="play"
          focus={focus}
          onPress={onTogglePlay}
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          radius={radius.full}
          style={{
            width: 64,
            height: 64,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primary,
            borderColor: colors.primary,
          }}
        >
          <MaterialIcons name={playing ? 'pause' : 'play-arrow'} size={34} color={colors.onPrimary} />
        </Focusable>
      </View>
    </View>
  );
}
