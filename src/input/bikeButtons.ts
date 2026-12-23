import type { ButtonEvent } from './types';

/**
 * Honda handlebar values, confirmed on an H'ness. Holds (07 mute, 08 menu,
 * 09 phone mode, 0A bike mode) are left to the bike.
 */
export const BIKE_BUTTONS: Record<number, ButtonEvent> = {
  0x01: 'up',
  0x02: 'down',
  0x03: 'back', // left
  0x04: 'enter', // right
};

export type BikeState =
  | 'searching'
  | 'connecting'
  | 'listening'
  | 'disconnected'
  | 'not-found'
  | 'bluetooth-off'
  | 'no-permission'
  | 'unsupported'
  | 'refused';

export const BIKE_STATE_TEXT: Record<BikeState, string> = {
  searching: 'Searching for the bike',
  connecting: 'Connecting to the bike',
  listening: 'Listening to the bike buttons',
  disconnected: 'Bike disconnected',
  'not-found': 'Bike not found',
  'bluetooth-off': 'Bluetooth is off',
  'no-permission': 'Allow "Nearby devices" for Wheely',
  unsupported: 'No button service on this device',
  refused: 'The bike refused the connection',
};
