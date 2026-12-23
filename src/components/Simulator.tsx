import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, Text, View } from 'react-native';
import { useController } from '../input/ControllerProvider';
import { useAppStore } from '../store/appStore';
import { useCallStore } from '../store/callStore';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import type { ButtonEvent } from '../input/types';

const BUTTONS: { event: ButtonEvent; icon: keyof typeof MaterialIcons.glyphMap; label: string }[] = [
  { event: 'up', icon: 'arrow-upward', label: 'Up' },
  { event: 'down', icon: 'arrow-downward', label: 'Down' },
  { event: 'enter', icon: 'check', label: 'Enter' },
  { event: 'back', icon: 'arrow-back', label: 'Back' },
];

/** On-screen stand-in for the bike's BLE HID remote. Toggle it in Settings → Controller. */
export function Simulator() {
  const show = useAppStore((s) => s.showSimulator);
  const setShow = useAppStore((s) => s.setShowSimulator);
  const { dispatch } = useController();
  const { colors } = useTheme();
  const callStatus = useCallStore((s) => s.status);
  const onCall = callStatus === 'incoming' || callStatus === 'active';

  // Stands in for a real call, which Expo Go cannot detect.
  const toggleCall = () => {
    if (onCall) useCallStore.getState().end();
    else {
      // The first favourite, so a real name and photo show up.
      const favourite = [...useAppStore.getState().favourites].sort((a, b) => a.name.localeCompare(b.name))[0];
      useCallStore.getState().ring(favourite?.name ?? 'Test caller', favourite?.number ?? '+91 00000 00000');
    }
  };

  if (!show) return null;

  return (
    <View
      style={{
        position: 'absolute',
        top: 56,
        right: spacing.md,
        zIndex: 100,
        gap: spacing.xs,
        padding: spacing.sm,
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerHighest,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        elevation: 12,
        shadowColor: '#000',
        shadowOpacity: 0.35,
        shadowRadius: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>CONTROLLER TEST</Text>
        <Pressable onPress={() => setShow(false)} hitSlop={8}>
          <MaterialIcons name="close" size={16} color={colors.onSurfaceVariant} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {BUTTONS.map((button) => (
          <Pressable
            key={button.event}
            accessibilityLabel={button.label}
            onPress={() => dispatch(button.event, 'simulator')}
            style={{
              width: 44,
              height: 44,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceContainerLow,
              borderWidth: 1,
              borderColor: colors.outlineVariant,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MaterialIcons name={button.icon} size={22} color={colors.primary} />
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={toggleCall}
        style={{
          minHeight: 36,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceContainerLow,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={[type.labelSm, { color: colors.primary }]}>{onCall ? 'END TEST CALL' : 'TEST INCOMING CALL'}</Text>
      </Pressable>
    </View>
  );
}
