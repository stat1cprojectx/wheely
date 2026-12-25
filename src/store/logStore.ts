import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Enough for a ride's worth of presses. */
const KEPT = 500;

/** What happened to the bike link and its presses, kept after the app closes. */
export const useLogStore = create<{ lines: string[] }>()(
  persist(() => ({ lines: [] as string[] }), {
    name: 'wheely-bike-log',
    storage: createJSONStorage(() => AsyncStorage),
    // Lines written before the saved ones have loaded go after them.
    merge: (saved, current) => ({
      lines: [...((saved as { lines?: string[] } | undefined)?.lines ?? []), ...current.lines].slice(-KEPT),
    }),
  }),
);

export function logEvent(text: string) {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = `${two(now.getDate())}/${two(now.getMonth() + 1)} ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}.${String(now.getMilliseconds()).padStart(3, '0')}`;
  useLogStore.setState((s) => ({ lines: [...s.lines, `${stamp} ${text}`].slice(-KEPT) }));
}
