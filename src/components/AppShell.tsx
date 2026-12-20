import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { spacing, useTheme } from '../theme/tokens';
import { Simulator } from './Simulator';
import { StatusStrip } from './StatusStrip';

type Props = {
  children: ReactNode;
  footer?: ReactNode;
};

export function AppShell({ children, footer }: Props) {
  const { colors, mode } = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <View style={{ flex: 1, padding: spacing.page, gap: spacing.sm }}>
        <StatusStrip />
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
        {footer}
      </View>
      <Simulator />
    </SafeAreaView>
  );
}
