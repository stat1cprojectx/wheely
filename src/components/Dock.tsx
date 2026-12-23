import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  onMore: () => void;
};

/** Full-width More button, edge-aligned with the cards above it. */
export function Dock({ focus, onMore }: Props) {
  const { colors } = useTheme();

  return (
    <Focusable
      id="more"
      focus={focus}
      onPress={onMore}
      accessibilityLabel="More"
      radius={radius.xl}
      style={{
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.md,
        backgroundColor: colors.surfaceContainer,
        borderColor: colors.outlineVariant,
      }}
    >
      <MaterialIcons name="more-horiz" size={30} color={colors.onSurface} />
      {/* Spare width: Android can measure the label too narrow and clip the last letter. */}
      <Text numberOfLines={1} style={[type.titleLg, { minWidth: 72, textAlign: 'center', color: colors.onSurface }]}>
        More
      </Text>
    </Focusable>
  );
}
