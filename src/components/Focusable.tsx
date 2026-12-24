import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius as radiusTokens, useTheme } from '../theme/tokens';
import type { FocusApi } from '../input/useFocusScope';
import { isCallLive, useCallStore } from '../store/callStore';

type Props = {
  id: string;
  focus: FocusApi;
  onPress?: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
};

/** Touch + HID friendly wrapper. Sets focus on touch-down, activates on press. */
export function Focusable({
  id,
  focus,
  onPress,
  children,
  style,
  radius = radiusTokens.lg,
  disabled,
  accessibilityLabel,
}: Props) {
  const { colors } = useTheme();
  // While the bike buttons are on a call button, hide the screen's own highlight.
  const isCallButton = id.startsWith('call-');
  const hiddenByCall = useCallStore((s) => s.focus !== null) && !isCallButton;
  const active = focus.isFocused(id) && !disabled && !hiddenByCall;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPressIn={() => {
        if (disabled) return;
        if (!isCallButton && isCallLive(useCallStore.getState().status)) useCallStore.getState().setFocus(null);
        focus.focus(id);
      }}
      onPress={() => !disabled && onPress?.()}
      style={({ pressed }) => [
        styles.base,
        { borderRadius: radius },
        active && {
          borderColor: colors.secondary,
          shadowColor: colors.secondary,
          shadowOpacity: 0.4,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 0 },
          elevation: 8,
        },
        pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] },
        disabled && styles.disabled,
        style,
      ]}
    >
      {children}
      {active && (
        // Yellow with a dark edge: stands out on the blue route and on the red and green buttons.
        <>
          <View pointerEvents="none" style={[styles.edge, { borderRadius: radius + 6 }]} />
          <View pointerEvents="none" style={[styles.ring, { borderRadius: radius + 4, borderColor: colors.secondary }]} />
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderColor: 'transparent',
  },
  ring: {
    position: 'absolute',
    inset: -4,
    borderWidth: 4,
  },
  edge: {
    position: 'absolute',
    inset: -6,
    borderWidth: 2,
    borderColor: '#0B0F14',
  },
  disabled: { opacity: 0.45 },
});
