import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  onAskAi: () => void;
  onMore: () => void;
  moreActive?: boolean;
};

export function Dock({ focus, onAskAi, onMore, moreActive }: Props) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.sm,
        flexDirection: 'row',
        gap: spacing.sm,
      }}
    >
      <Focusable
        id="ask-ai"
        focus={focus}
        onPress={onAskAi}
        accessibilityLabel="Ask AI"
        style={{
          flex: 1,
          minHeight: 56,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primary,
          borderColor: colors.primary,
        }}
      >
        <MaterialIcons name="auto-awesome" size={30} color={colors.onPrimary} />
      </Focusable>

      <Focusable
        id="more"
        focus={focus}
        onPress={onMore}
        accessibilityLabel="More"
        style={{
          flex: 1,
          minHeight: 56,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: moreActive ? colors.secondary : colors.surfaceContainerHigh,
          borderColor: moreActive ? colors.secondary : colors.outlineVariant,
        }}
      >
        <MaterialIcons
          name={moreActive ? 'music-note' : 'more-horiz'}
          size={30}
          color={moreActive ? colors.onSecondary : colors.onSurface}
        />
      </Focusable>
    </View>
  );
}
