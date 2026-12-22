import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useState } from 'react';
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
  track?: { title: string; artist: string };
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

export function MediaCard({ focus, variant = 'compact', playing, onTogglePlay, onPrevious, onNext, track }: Props) {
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

  // Landing variant: spans the bottom two of six stacked rows — artwork and
  // transport controls on top, track details below a divider. Measure the row
  // so artwork/controls never exceed the section on shorter screens.
  const [rowHeight, setRowHeight] = useState(136);
  const artSize = Math.min(136, Math.max(48, Math.floor(rowHeight)));
  const sideControlSize = Math.min(56, artSize);
  const playControlSize = Math.min(64, artSize);
  const control = (
    id: string,
    label: string,
    icon: keyof typeof MaterialIcons.glyphMap,
    size: number,
    iconSize: number,
    backgroundColor: string,
    foregroundColor: string,
    onPress?: () => void,
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={label}
      radius={radius.lg}
      style={{
        flex: 1,
        height: size,
        minWidth: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor,
        borderColor: colors.outlineVariant,
      }}
    >
      <MaterialIcons name={icon} size={iconSize} color={foregroundColor} />
    </Focusable>
  );

  return (
    <View
      style={{
        flex: 2,
        minHeight: 120,
        borderRadius: radius.xl,
        backgroundColor: colors.surfaceContainer,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.sm,
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: spacing.sm,
      }}
    >
      <View
        onLayout={(event) => setRowHeight(event.nativeEvent.layout.height)}
        style={{ flex: 1, minHeight: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
      >
        <Artwork size={artSize} iconSize={Math.round(artSize * 0.38)} />
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          {control('prev', 'Previous track', 'skip-previous', sideControlSize, Math.round(sideControlSize * 0.5), colors.surfaceContainerHigh, colors.onSurface, onPrevious)}
          {control('play', playing ? 'Pause' : 'Play', playing ? 'pause' : 'play-arrow', playControlSize, Math.round(playControlSize * 0.56), colors.primary, colors.onPrimary, onTogglePlay)}
          {control('next', 'Next track', 'skip-next', sideControlSize, Math.round(sideControlSize * 0.5), colors.surfaceContainerHigh, colors.onSurface, onNext)}
        </View>
      </View>

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: colors.outlineVariant,
          paddingTop: spacing.sm,
          paddingHorizontal: spacing.xs,
          flexDirection: 'row',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: spacing.md,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={1}>
            {track?.title ?? 'Everything In Its Right Place'}
          </Text>
          <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
            {track?.artist ?? 'Radiohead • Kid A'}
          </Text>
        </View>
        <Text style={[type.monoSml, { color: colors.primary }]}>Spotify</Text>
      </View>
    </View>
  );
}
