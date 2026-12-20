import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, View } from 'react-native';
import { useFocusScope } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  onClose: () => void;
  title?: string;
  prompt?: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
  accent?: string;
  scopeId?: string;
  closeId?: string;
  closeLabel?: string;
};

export function AiOverlay({
  onClose,
  title = 'Listening…',
  prompt = 'Say a destination or ask a question',
  icon = 'auto-awesome',
  accent,
  scopeId = 'ai-overlay',
  closeId = 'ai-close',
  closeLabel = 'Close assistant',
}: Props) {
  const { colors } = useTheme();
  const accentColor = accent ?? colors.primary;
  const scope = useFocusScope({
    id: scopeId,
    priority: 10,
    order: [closeId],
    initial: closeId,
    onEnter: onClose,
    onBack: () => {
      onClose();
      return true;
    },
  });

  return (
    <View
      style={{
        position: 'absolute',
        left: spacing.sm,
        right: spacing.sm,
        bottom: spacing.xl,
        zIndex: 20,
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerHigh,
        borderWidth: 1,
        borderColor: accentColor,
        padding: spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
      }}
    >
      <View style={{ width: 36, height: 36, borderRadius: radius.full, backgroundColor: accentColor, alignItems: 'center', justifyContent: 'center' }}>
        <MaterialIcons name={icon} size={20} color={colors.onPrimary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.titleMd, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{prompt}</Text>
      </View>
      <Focusable
        id={closeId}
        focus={scope}
        onPress={onClose}
        accessibilityLabel={closeLabel}
        radius={radius.full}
        style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainer, borderColor: colors.outlineVariant }}
      >
        <MaterialIcons name="close" size={20} color={colors.onSurfaceVariant} />
      </Focusable>
    </View>
  );
}
