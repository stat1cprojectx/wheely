import { useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { albumColors } from './albumPalette';

export const FONTS = {
  display: 'Lexend_700Bold',
  displaySemi: 'Lexend_600SemiBold',
  body: 'AtkinsonHyperlegible_400Regular',
  label: 'AtkinsonHyperlegible_700Bold',
  mono: 'GeistMono_600SemiBold',
  monoMedium: 'GeistMono_500Medium',
} as const;

const dark = {
  primary: '#60A5FA',
  onPrimary: '#082042',
  primaryContainer: '#2563EB',
  onPrimaryContainer: '#EFF6FF',
  secondary: '#FACC15',
  onSecondary: '#1F1600',
  secondaryContainer: '#854D0E',
  onSecondaryContainer: '#FEF9C3',
  tertiary: '#38BDF8',
  onTertiary: '#082F49',
  error: '#F87171',
  onError: '#450A0A',
  errorContainer: '#B91C1C',
  onErrorContainer: '#FEE2E2',
  success: '#22C55E',
  onSuccess: '#052E16',
  background: '#0F1419',
  onBackground: '#F1F5F9',
  surface: '#0F1419',
  surfaceDim: '#090D11',
  surfaceBright: '#2B3542',
  surfaceContainerLowest: '#0A0E13',
  surfaceContainerLow: '#161D26',
  surfaceContainer: '#1C2430',
  surfaceContainerHigh: '#252F3E',
  surfaceContainerHighest: '#303D4F',
  onSurface: '#F1F5F9',
  surfaceVariant: '#334155',
  onSurfaceVariant: '#CBD5E1',
  outline: '#94A3B8',
  outlineVariant: '#334155',
};

const light = {
  primary: '#356AC3',
  onPrimary: '#FFFFFF',
  primaryContainer: '#D6E3F7',
  onPrimaryContainer: '#1B3B73',
  secondary: '#D49B1A',
  onSecondary: '#241B05',
  secondaryContainer: '#F5E8C4',
  onSecondaryContainer: '#423108',
  tertiary: '#2E82B5',
  onTertiary: '#101010',
  error: '#C94A4A',
  onError: '#FFFFFF',
  errorContainer: '#F5E1E1',
  onErrorContainer: '#6E2525',
  success: '#51A36F',
  onSuccess: '#0D2114',
  background: '#F4F6F9',
  onBackground: '#1E293B',
  surface: '#F4F6F9',
  surfaceDim: '#E5E9F0',
  surfaceBright: '#FFFFFF',
  surfaceContainerLowest: '#EAF0F6',
  surfaceContainerLow: '#FFFFFF',
  surfaceContainer: '#FFFFFF',
  surfaceContainerHigh: '#EDF1F7',
  surfaceContainerHighest: '#E1E7F0',
  onSurface: '#1E293B',
  surfaceVariant: '#CBD5E1',
  onSurfaceVariant: '#475569',
  outline: '#64748B',
  outlineVariant: '#D5DDE8',
};

export type Palette = typeof dark;

const mapDark = {
  background: '#0F1419',
  water: '#161D26',
  park: '#12261C',
  street: '#1C2430',
  arterial: '#2B3542',
  label: '#94A3B8',
  routeHalo: '#1E3A8A',
  routeBorder: '#0B1B3F',
  route: '#60A5FA',
  routeTraveledHalo: '#2B3542',
  routeTraveled: '#94A3B8',
  puckHalo: '#60A5FA',
  puckRing: '#93C5FD',
  puckFill: '#161D26',
};

const mapLight = {
  background: '#EAF0F6',
  water: '#D6E3F7',
  park: '#DCEFE1',
  street: '#FFFFFF',
  arterial: '#F8FAFC',
  label: '#475569',
  routeHalo: '#BFDBFE',
  routeBorder: '#14305F',
  route: '#356AC3',
  routeTraveledHalo: '#E2E8F0',
  routeTraveled: '#94A3B8',
  puckHalo: '#356AC3',
  puckRing: '#1B3B73',
  puckFill: '#FFFFFF',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  page: 12,
} as const;

/** Height of the buttons along the bottom of a map (start, ride bar, arrived, map pick). */
export const controlHeight = 56;
/** Lifts map logos and attribution above those buttons. */
export const logoLift = controlHeight + spacing.xs;

/** Height of the media card on map screens, and of the call card that replaces it. */
export const mediaCardHeight = 112;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

export const type = {
  displayLgMobile: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.25, fontWeight: '700' as const },
  headlineLg: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.2, fontWeight: '600' as const },
  headlineMd: { fontFamily: FONTS.displaySemi, fontSize: 20, lineHeight: 26, letterSpacing: -0.15, fontWeight: '600' as const },
  titleLg: { fontFamily: FONTS.displaySemi, fontSize: 18, lineHeight: 24, fontWeight: '600' as const },
  titleMd: { fontFamily: FONTS.label, fontSize: 16, lineHeight: 22, fontWeight: '700' as const },
  bodyMd: { fontFamily: FONTS.body, fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  bodySm: { fontFamily: FONTS.body, fontSize: 12, lineHeight: 16, letterSpacing: 0.1, fontWeight: '400' as const },
  labelLg: { fontFamily: FONTS.label, fontSize: 14, lineHeight: 18, letterSpacing: 0.1, fontWeight: '700' as const },
  labelSm: { fontFamily: FONTS.label, fontSize: 12, lineHeight: 14, letterSpacing: 0.2, fontWeight: '700' as const },
  monoMd: { fontFamily: FONTS.mono, fontSize: 14, lineHeight: 18, fontWeight: '600' as const },
  monoSml: { fontFamily: FONTS.monoMedium, fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
} as const;

export function useTheme() {
  const mode = useAppStore((s) => s.theme);
  const accent = useAppStore((s) => (s.albumTheme ? s.albumAccent : null));
  return useMemo(
    () => ({
      mode,
      colors: { ...(mode === 'dark' ? dark : light), ...(accent ? albumColors(accent, mode) : null) },
      map: mode === 'dark' ? mapDark : mapLight,
      spacing,
      radius,
      type,
    }),
    [mode, accent],
  );
}

export type Theme = ReturnType<typeof useTheme>;
