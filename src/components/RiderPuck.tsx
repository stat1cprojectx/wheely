import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme/tokens';

type Props = {
  /** On-screen rotation in degrees: compass bearing minus camera bearing. */
  heading: number;
  /** Current camera zoom; only a mild size compensation is applied. */
  zoom?: number;
};

/**
 * Screen-space navigation chevron for MapLibre (react-native-maps uses the
 * native bitmap in riderPuckImage.ts). Major nav apps (Google Maps, Mapbox,
 * HERE, TomTom) keep the rider puck constant in dp while zoom adapts to speed,
 * with a separate geographic accuracy halo in meters. Rendering the arrow as a
 * geographic polygon makes it huge at zoom 19 and nearly invisible at zoom 15.
 */
export function RiderPuck({ heading, zoom = 18 }: Props) {
  const { map } = useTheme();
  const scale = Math.min(1.08, Math.max(0.86, 0.86 + (zoom - 15) * 0.055));
  const size = Math.round(36 * scale);

  return (
    <View
      pointerEvents="none"
      style={{
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000000',
        shadowOpacity: 0.45,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 1 },
        elevation: 4,
      }}
    >
      <View
        style={{
          width: size,
          height: size,
          transform: [{ rotate: `${heading}deg` }],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 36 36">
          <Path
            d="M18 2 L30.5 32.5 L18 25.5 L5.5 32.5 Z"
            fill={map.puckHalo}
            stroke="#FFFFFF"
            strokeWidth={2.4}
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    </View>
  );
}
