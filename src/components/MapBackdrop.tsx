import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { radius, useTheme } from '../theme/tokens';

/** The shade starts this far above the tiles. */
const SHADE_LEAD = 120;

type Props = {
  /** Height of the strip the floating tiles cover. */
  coveredBottom: number;
  children: ReactNode;
};

/**
 * Edge-to-edge map with a border along the top only, darkened towards the
 * bottom so the tiles floating on it stand out.
 */
export function MapBackdrop({ coveredBottom, children }: Props) {
  const { colors, mode } = useTheme();
  const darkness = mode === 'dark' ? 0.8 : 0.4;

  return (
    <View
      style={{
        flex: 1,
        borderTopLeftRadius: radius.xl,
        borderTopRightRadius: radius.xl,
        borderTopWidth: 1,
        borderColor: colors.outlineVariant,
        overflow: 'hidden',
        backgroundColor: colors.surfaceContainerLowest,
      }}
    >
      {children}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: coveredBottom + SHADE_LEAD }}
      >
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="map-shade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity={0} />
              <Stop offset="0.5" stopColor="#000" stopOpacity={darkness * 0.6} />
              <Stop offset="1" stopColor="#000" stopOpacity={darkness} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#map-shade)" />
        </Svg>
      </View>
    </View>
  );
}
