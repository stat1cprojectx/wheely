import { Circle, G, Path, Polygon, Rect, Svg, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../theme/tokens';

const ROUTE = 'M178 455 L178 335 Q178 295 205 268 L262 212 Q285 190 298 158 L338 55';

/** Design-matched offline map. Used until a Google Maps API key is configured. */
export function VectorMap({ active }: { active: boolean }) {
  const { map, colors } = useTheme();

  return (
    <Svg width="100%" height="100%" viewBox="0 0 390 460" preserveAspectRatio="xMidYMid slice">
      <Rect width="390" height="460" fill={map.background} />
      <Path d="M295 0 L390 0 L390 280 L330 230 L310 140 Z" fill={map.water} />
      <Rect x="42" y="25" width="76" height="44" rx="8" fill={map.park} />

      <G stroke={map.street} strokeWidth="2">
        <Path d="M0 90 L310 90" />
        <Path d="M0 155 L320 155" />
        <Path d="M0 220 L340 220" />
        <Path d="M0 285 L390 285" />
        <Path d="M0 350 L390 350" />
        <Path d="M70 0 L70 460" />
        <Path d="M145 0 L145 460" />
        <Path d="M225 0 L225 460" />
        <Path d="M295 120 L295 460" />
      </G>

      <G stroke={map.arterial} strokeWidth="6" strokeLinecap="round">
        <Path d="M-10 390 L185 330 L260 220 L360 110" fill="none" />
        <Path d="M40 0 L120 260 L90 460" fill="none" />
      </G>

      {active && (
        <>
          <Path d={ROUTE} fill="none" stroke={map.routeHalo} strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
          <Path d={ROUTE} fill="none" stroke={map.route} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}

      <SvgText x="58" y="212" fill={map.label} fontSize="11" fontWeight="700" fontFamily="Atkinson Hyperlegible">
        Harrison St
      </SvgText>
      <SvgText x="235" y="268" fill={active ? map.puckRing : map.label} fontSize="11" fontWeight="700" fontFamily="Atkinson Hyperlegible">
        {active ? 'I-80 E' : 'Market St'}
      </SvgText>
      <SvgText x="255" y="135" fill={active ? map.route : map.label} fontSize="11" fontWeight="700" fontFamily="Atkinson Hyperlegible">
        {active ? 'Bay Bridge' : 'Embarcadero'}
      </SvgText>

      {active ? (
        <>
          <Circle cx="178" cy="348" r="22" fill={map.puckHalo} fillOpacity="0.22" />
          <Circle cx="178" cy="348" r="14" fill={map.puckFill} stroke={map.puckRing} strokeWidth="2.5" />
          <Polygon points="178,339 185,355 178,351 171,355" fill={map.puckRing} />
        </>
      ) : (
        <>
          <Circle cx="185" cy="230" r="20" fill={map.puckHalo} fillOpacity="0.22" />
          <Circle cx="185" cy="230" r="8" fill={map.puckHalo} stroke={colors.onPrimary} strokeWidth="2.5" />
        </>
      )}
    </Svg>
  );
}
