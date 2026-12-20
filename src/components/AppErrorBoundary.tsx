import React, { type ErrorInfo } from 'react';
import { ScrollView, Text } from 'react-native';

type State = { error: Error | null };

/** Shows startup failures on the device instead of leaving the native splash up. */
export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Wheely] fatal render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    const { message, stack } = this.state.error;
    return (
      <ScrollView style={{ flex: 1, backgroundColor: '#0F1419', padding: 24 }}>
        <Text style={{ color: '#F87171', fontSize: 22, fontWeight: '700' }}>Wheely failed to start</Text>
        <Text style={{ color: '#F1F5F9', fontSize: 14, marginTop: 16 }}>{message}</Text>
        {!!stack && (
          <Text style={{ color: '#94A3B8', fontSize: 11, marginTop: 16 }}>
            {stack.split('\n').slice(0, 8).join('\n')}
          </Text>
        )}
      </ScrollView>
    );
  }
}
