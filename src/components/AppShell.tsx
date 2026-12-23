import { StatusBar } from 'expo-status-bar';
import { useCardAnimation } from 'expo-router/js-stack';
import type { ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DIM, range } from '../navigation/transitions';
import { useSliding } from '../navigation/useSlides';
import { useCallStore } from '../store/callStore';
import { spacing, useTheme } from '../theme/tokens';
import { CallCard } from './CallCard';
import { CallSection } from './CallSection';
import { Simulator } from './Simulator';

type Props = {
  children: ReactNode;
  footer?: ReactNode;
  /** The screen shows the call card in its own layout. */
  hostsCall?: boolean;
  /** Slides up over the previous screen (More), which is dimmed instead of this one. */
  liftsIn?: boolean;
  /** Maps must not be cached as an image while the screen moves. */
  hasMap?: boolean;
  /** Drawn behind the whole screen below the status bar; content floats on it. */
  backdrop?: ReactNode;
};

export function AppShell({ children, footer, hostsCall = false, liftsIn = false, hasMap = false, backdrop }: Props) {
  const { colors, mode } = useTheme();
  const callStatus = useCallStore((s) => s.status);
  const insets = useSafeAreaInsets();
  const { current } = useCardAnimation();
  const sliding = useSliding();

  return (
    <View
      renderToHardwareTextureAndroid={sliding && !hasMap}
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      {backdrop && (
        <View style={{ position: 'absolute', top: insets.top + spacing.page, left: 0, right: 0, bottom: 0 }}>
          {backdrop}
        </View>
      )}
      <View pointerEvents="box-none" style={{ flex: 1, padding: spacing.page, gap: spacing.sm }}>
        <View pointerEvents="box-none" style={{ flex: 1, minHeight: 0 }}>{children}</View>
        {!hostsCall && <CallSection status={callStatus} renderCall={(view) => <CallCard view={view} />} />}
        {footer}
      </View>
      <Simulator />
      {!liftsIn && (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { zIndex: 100, backgroundColor: '#000', opacity: range(current.progress, DIM, 0) }]}
        />
      )}
    </View>
  );
}
