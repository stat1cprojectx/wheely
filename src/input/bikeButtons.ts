import type { ButtonEvent } from './types';

/**
 * Honda handlebar values, confirmed on an H'ness. Holds (07 mute, 08 menu,
 * 09 phone mode, 0A bike mode) do nothing in the app; 0A is undone by
 * bikeScreen.ts.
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
  | 'bike-screen'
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
  'bike-screen': 'Bike is on its own screen: buttons off',
  disconnected: 'Bike disconnected',
  'not-found': 'Bike not found',
  'bluetooth-off': 'Bluetooth is off',
  'no-permission': 'Allow "Nearby devices" for Wheely',
  unsupported: 'No button service on this device',
  refused: 'The bike refused the connection',
};
