/**
 * Native marker bitmaps for the rider arrow. A bitmap marker with `flat` +
 * `rotation` is rotated by the map itself (geographic bearing), so it stays
 * aligned to the road however the camera turns, and Android can't clip or
 * freeze it the way it does a custom-view marker snapshot.
 */
export const RIDER_PUCK_IMAGE = {
  dark: require('../../assets/rider-puck-dark.png'),
  light: require('../../assets/rider-puck-light.png'),
};
