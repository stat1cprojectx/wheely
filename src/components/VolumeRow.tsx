import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRef } from 'react';
import { Text, View, type GestureResponderEvent } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  /** 0 to 1. */
  fraction: number;
  /** Entered: Up and Down now change the volume instead of moving the highlight. */
  adjusting: boolean;
  onSet: (fraction: number) => void;
  onPress: () => void;
};

const THUMB = 24;

/** The media volume card at the top of More. */
export function VolumeRow({ focus, fraction, adjusting, onSet, onPress }: Props) {
  const { colors } = useTheme();
  const width = useRef(0);
  const accent = adjusting ? colors.secondary : colors.primary;
  const percent = Math.round(fraction * 100);

  const drag = (event: GestureResponderEvent) => {
    const travel = width.current - THUMB;
    if (travel > 0) onSet(Math.min(1, Math.max(0, (event.nativeEvent.locationX - THUMB / 2) / travel)));
  };

  return (
    <Focusable
      id="volume"
      focus={focus}
      onPress={onPress}
      accessibilityLabel={`Volume ${percent}%`}
      radius={radius.xl}
      style={{
        flexShrink: 1,
        flexBasis: 128,
        minHeight: 96,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.md,
        paddingRight: spacing.lg,
        backgroundColor: adjusting ? colors.surfaceContainerHigh : colors.surfaceContainer,
        borderColor: colors.outlineVariant,
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: radius.lg,
          backgroundColor: adjusting ? colors.secondaryContainer : colors.surfaceContainerHigh,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons
          name={percent === 0 ? 'volume-off' : 'volume-up'}
          size={40}
          color={adjusting ? colors.onSecondaryContainer : colors.primary}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={1}>Volume</Text>
          <Text style={[type.monoMd, { color: colors.onSurface }]}>{percent}%</Text>
        </View>
        {/* Touches land on this view itself, so their position is along the track. */}
        <View
          onLayout={(event) => {
            width.current = event.nativeEvent.layout.width;
          }}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(event) => {
            focus.focus('volume');
            drag(event);
          }}
          onResponderMove={drag}
          onResponderTerminationRequest={() => false}
          style={{ height: 36, justifyContent: 'center' }}
        >
          <View pointerEvents="none" style={{ height: 8, borderRadius: radius.full, backgroundColor: colors.surfaceVariant }}>
            <View style={{ width: `${percent}%`, height: 8, borderRadius: radius.full, backgroundColor: accent }} />
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: THUMB }}>
            <View
              style={{
                position: 'absolute',
                left: `${percent}%`,
                top: -THUMB / 2,
                width: THUMB,
                height: THUMB,
                borderRadius: radius.full,
                backgroundColor: accent,
                borderWidth: 2,
                borderColor: colors.onSurface,
              }}
            />
          </View>
        </View>
        <Text style={[type.labelSm, { color: adjusting ? colors.onSurface : colors.onSurfaceVariant }]} numberOfLines={1}>
          {adjusting ? 'Up louder • Down quieter • Back when done' : 'Enter to adjust'}
        </Text>
      </View>
    </Focusable>
  );
}
