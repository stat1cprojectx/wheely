import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { controlHeight, radius, useTheme } from '../theme/tokens';

type Props = {
  /** Height of the strip the floating tiles cover. */
  coveredBottom: number;
  children: ReactNode;
};

/**
 * Edge-to-edge map with a border along the top only. From the top of the bottom
 * buttons it fades out until the map is barely visible at the screen edge.
 */
export function MapBackdrop({ coveredBottom, children }: Props) {
  const { colors, mode } = useTheme();
  // Black in the dark theme; the light theme fades to its own background.
  const shade = mode === 'dark' ? '#000' : colors.background;
  const height = coveredBottom + controlHeight;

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
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height }}>
        {/* Keyed by height: the drawing otherwise keeps its old size when the tiles change. */}
        <Svg key={height} width="100%" height={height}>
          <Defs>
            <LinearGradient id="map-shade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={shade} stopOpacity={0} />
              <Stop offset="0.35" stopColor={shade} stopOpacity={0.65} />
              <Stop offset="0.65" stopColor={shade} stopOpacity={0.87} />
              <Stop offset="1" stopColor={shade} stopOpacity={0.95} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={height} fill="url(#map-shade)" />
        </Svg>
      </View>
    </View>
  );
}
