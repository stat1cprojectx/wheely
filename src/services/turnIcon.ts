import type MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';

type IconName = ComponentProps<typeof MaterialIcons>['name'];

/** Banner icon for a Google (`UTURN_RIGHT`) or OSRM (`turn slight left`) maneuver. */
export function turnIcon(maneuver?: string): IconName {
  const text = (maneuver ?? '').toLowerCase().replace(/_/g, ' ');
  const side = /\bleft\b/.test(text) ? 'left' : /\bright\b/.test(text) ? 'right' : null;

  if (text.includes('arrive')) return 'flag';
  // Traffic keeps left here, so a U-turn with no side given goes to the right.
  if (/u-?turn/.test(text)) return side === 'left' ? 'u-turn-left' : 'u-turn-right';
  if (/roundabout|rotary/.test(text)) return side === 'right' ? 'roundabout-right' : 'roundabout-left';
  if (text.includes('ferry')) return 'directions-boat';
  if (text.includes('merge')) return 'merge';
  if (!side) return 'straight';
  if (text.includes('ramp')) return `ramp-${side}`;
  if (text.includes('fork')) return `fork-${side}`;
  if (text.includes('sharp')) return `turn-sharp-${side}`;
  if (text.includes('slight')) return `turn-slight-${side}`;
  return `turn-${side}`;
}
