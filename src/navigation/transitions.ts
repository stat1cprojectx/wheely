import { Animated, Easing } from 'react-native';
import type { StackCardInterpolationProps, StackCardInterpolatedStyle } from 'expo-router/js-stack';

export const SLIDE_MS = 350;
/** How dark a covered screen is; it brightens as the cover slides off. */
export const DIM = 0.5;
// Eases in as well as out, so a late first frame doesn't show as a jump.
export const EASING = Easing.bezier(0.4, 0, 0.2, 1);

const timing = { animation: 'timing' as const, config: { duration: SLIDE_MS, easing: EASING } };
export const transitionSpec = { open: timing, close: timing };

let lockedUntil = 0;
/** Bike buttons are ignored mid-slide, when the leaving view is still mounted. */
export function lockSlide() {
  lockedUntil = Date.now() + SLIDE_MS + 50;
}
export const slideLocked = () => Date.now() < lockedUntil;

export const range = (value: Animated.AnimatedInterpolation<number>, from: number, to: number) =>
  value.interpolate({ inputRange: [0, 1], outputRange: [from, to], extrapolate: 'clamp' });

/**
 * The older screen behaves like a cover: it slides off to the left and the new
 * one is revealed underneath. Back reverses it. AppShell does the dimming, as
 * fading a whole screen makes Android redraw it off screen on every frame.
 *
 * The stack always draws the new card on top, so it is clipped to the area the
 * old one has left (the clip moves, the content inside stays still). The stack
 * also runs this on the screen being covered, which is what moves it (`next`).
 */
export function revealFromLeft({ current, next, layouts }: StackCardInterpolationProps): StackCardInterpolatedStyle {
  const width = layouts.screen.width;
  const counter = range(current.progress, -width, 0);
  return {
    containerStyle: {
      overflow: 'hidden',
      transform: [{ translateX: range(current.progress, width, 0) }],
    },
    cardStyle: {
      transform: [{ translateX: next ? Animated.add(counter, range(next.progress, 0, -width)) : counter }],
    },
  };
}

/**
 * More is pulled up from the bottom. The stack runs this on the screen under
 * More too, so it must not move anything based on `next`. Screens opened from
 * More bring their own animation, which pushes it off to the left.
 */
export function moreFromBottom({ current, layouts }: StackCardInterpolationProps): StackCardInterpolatedStyle {
  return {
    cardStyle: { transform: [{ translateY: range(current.progress, layouts.screen.height, 0) }] },
    overlayStyle: { backgroundColor: '#000', opacity: range(current.progress, 0, DIM) },
  };
}
