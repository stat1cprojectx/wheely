import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
};

export function AppShell({ children, footer, hostsCall = false }: Props) {
  const { colors, mode } = useTheme();
  const callStatus = useCallStore((s) => s.status);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <View style={{ flex: 1, padding: spacing.page, gap: spacing.sm }}>
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
        {!hostsCall && <CallSection status={callStatus} renderCall={(view) => <CallCard view={view} />} />}
        {footer}
      </View>
      <Simulator />
    </SafeAreaView>
  );
}
