import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { useMediaStore } from '../services/media';
import { useAppStore } from '../store/appStore';
import { controlHeight, mediaCardHeight, radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  variant?: 'card' | 'full';
  playing: boolean;
  onTogglePlay: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
};

/** How strongly the cover's tint lies over the cover. */
const TINT_OPACITY = 0.62;

export function MediaCard({ focus, variant = 'card', playing, onTogglePlay, onPrevious, onNext }: Props) {
  const { colors } = useTheme();
  const started = useAppStore((s) => s.mediaStarted);
  // Takes the title's place while a music app is being started, or if it fails.
  const status = useMediaStore((s) => s.status);
  const track = useMediaStore((s) => s.track);
  const songAccess = useMediaStore((s) => s.songAccess);
  // A cover that fails to load is left out.
  const [failedArt, setFailedArt] = useState('');
  const art = track?.art && track.art !== failedArt ? track.art : null;
  const tint = track?.tint || '#1C2430';

  const title = status ?? track?.title ?? 'Music';
  const artist = status
    ? ''
    : songAccess === false
      ? 'Song names: turn on in Settings'
      : (track?.artist ?? '');

  // Over a cover everything is light on dark, whatever the theme.
  const titleColor = art ? '#FFFFFF' : colors.onSurface;
  const artistColor = art ? '#E2E8F0' : colors.onSurfaceVariant;
  const playFill = art ? '#F8FAFC' : colors.primary;
  const playIcon = art ? tint : colors.onPrimary;
  const skipFill = art ? tint : colors.surfaceContainerHigh;
  const skipIcon = art ? '#FFFFFF' : colors.onSurface;

  const control = (
    id: 'prev' | 'play' | 'next',
    size: ViewStyle,
    iconSize: number,
  ) => {
    const play = id === 'play';
    return (
      <Focusable
        id={id}
        focus={focus}
        onPress={play ? onTogglePlay : id === 'prev' ? onPrevious : onNext}
        accessibilityLabel={play ? (playing ? 'Pause' : 'Play') : id === 'prev' ? 'Previous track' : 'Next track'}
        radius={radius.lg}
        style={{
          ...size,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: play ? playFill : skipFill,
          borderColor: art ? 'transparent' : colors.outlineVariant,
        }}
      >
        <MaterialIcons
          name={play ? (playing ? 'pause' : 'play-arrow') : id === 'prev' ? 'skip-previous' : 'skip-next'}
          size={iconSize}
          color={play ? playIcon : skipIcon}
        />
      </Focusable>
    );
  };

  // The cover fills the section, cropped to its shape, under its own tint.
  const background = (corner: number) =>
    art && (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius: corner - 1, overflow: 'hidden', backgroundColor: tint }]}
      >
        <Image
          source={{ uri: art }}
          resizeMode="cover"
          onError={() => setFailedArt(art)}
          accessibilityIgnoresInvertColors
          style={{ width: '100%', height: '100%' }}
        />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: TINT_OPACITY }]} />
      </View>
    );

  // Until music has started there is just one button: a slim one on map screens,
  // filling the music section on the main menu.
  if (!started) {
    const full = variant === 'full';
    return (
      <Focusable
        id="play"
        focus={focus}
        onPress={onTogglePlay}
        accessibilityLabel="Play songs"
        radius={full ? radius.xl : radius.lg}
        style={{
          ...(full ? { flex: 1, alignSelf: 'stretch' } : { height: controlHeight }),
          flexDirection: full ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.sm,
          backgroundColor: colors.primary,
          borderColor: colors.primary,
        }}
      >
        <MaterialIcons name="play-arrow" size={full ? 56 : 24} color={colors.onPrimary} />
        <Text style={[full ? type.headlineLg : type.titleMd, { color: colors.onPrimary }]} numberOfLines={1}>
          {status ?? 'PLAY SONGS'}
        </Text>
      </Focusable>
    );
  }

  const frame = {
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  };

  // Map screens: one card height everywhere, shared with the call card.
  if (variant === 'card') {
    const size = { flex: 1, height: 48 };
    return (
      <View style={[frame, { height: mediaCardHeight, justifyContent: 'center', gap: 6, paddingHorizontal: spacing.md }]}>
        {background(radius.xl)}
        <View>
          <Text maxFontSizeMultiplier={1} style={[type.titleMd, { color: titleColor }]} numberOfLines={1}>{title}</Text>
          {!!artist && (
            <Text maxFontSizeMultiplier={1} style={[type.bodyMd, { color: artistColor }]} numberOfLines={1}>{artist}</Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          {control('prev', size, 28)}
          {control('play', { ...size, flex: 1.3 }, 32)}
          {control('next', size, 28)}
        </View>
      </View>
    );
  }

  // Main menu: the song at the top left, over the cover, and previous, play and
  // next stacked down the right half. A long title wraps to three lines and then
  // ends in "…"; the artist follows straight after it.
  const stacked = { flex: 1, maxHeight: 128, minHeight: 56 };
  return (
    <View
      style={[frame, { flex: 1, minHeight: 216, flexDirection: 'row', padding: spacing.md, gap: spacing.md }]}
    >
      {background(radius.xl)}
      <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
        <Text maxFontSizeMultiplier={1.2} style={[type.displayLgMobile, { color: titleColor }]} numberOfLines={3}>
          {title}
        </Text>
        {!!artist && (
          <Text maxFontSizeMultiplier={1.2} style={[type.headlineMd, { color: artistColor }]} numberOfLines={2}>
            {artist}
          </Text>
        )}
      </View>
      <View style={{ width: '52%', justifyContent: 'center', gap: spacing.md }}>
        {control('prev', stacked, 56)}
        {control('play', stacked, 64)}
        {control('next', stacked, 56)}
      </View>
    </View>
  );
}
