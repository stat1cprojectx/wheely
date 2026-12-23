import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius as radiusTokens, useTheme } from '../theme/tokens';
import type { FocusApi } from '../input/useFocusScope';
import { useCallStore } from '../store/callStore';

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
        if (!isCallButton && useCallStore.getState().status === 'active') useCallStore.getState().setFocus(null);
        focus.focus(id);
      }}
      onPress={() => !disabled && onPress?.()}
      style={({ pressed }) => [
        styles.base,
        { borderRadius: radius },
        active && {
          borderColor: colors.primary,
          shadowColor: colors.primary,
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
        <View
          pointerEvents="none"
          style={[
            styles.ring,
            { borderRadius: radius + 3, borderColor: colors.primary },
          ]}
        />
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
    inset: -3,
    borderWidth: 3,
  },
  disabled: { opacity: 0.45 },
});
