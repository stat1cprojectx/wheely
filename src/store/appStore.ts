import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemeMode = 'dark' | 'light';
export type UnitMode = 'US' | 'METRIC';

type AppState = {
  theme: ThemeMode;
  volume: number;
  voiceWake: boolean;
  visorContrast: boolean;
  units: UnitMode;
  hidEnabled: boolean;
  showSimulator: boolean;
  destination: string | null;
  destinationSubtitle: string | null;
  lastKey: string | null;
  textEditing: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setVolume: (value: number) => void;
  adjustVolume: (delta: number) => void;
  toggleVoiceWake: () => void;
  toggleVisorContrast: () => void;
  toggleUnits: () => void;
  setHidEnabled: (enabled: boolean) => void;
  setShowSimulator: (show: boolean) => void;
  setDestination: (destination: string, subtitle?: string) => void;
  clearDestination: () => void;
  setLastKey: (key: string | null) => void;
  setTextEditing: (editing: boolean) => void;
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'dark',
      volume: 80,
      voiceWake: true,
      visorContrast: true,
      units: 'US',
      hidEnabled: true,
      showSimulator: false,
      destination: null,
      destinationSubtitle: null,
      lastKey: null,
      textEditing: false,
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setVolume: (value) => set({ volume: Math.min(100, Math.max(0, value)) }),
      adjustVolume: (delta) => set((s) => ({ volume: Math.min(100, Math.max(0, s.volume + delta)) })),
      toggleVoiceWake: () => set((s) => ({ voiceWake: !s.voiceWake })),
      toggleVisorContrast: () => set((s) => ({ visorContrast: !s.visorContrast })),
      toggleUnits: () => set((s) => ({ units: s.units === 'US' ? 'METRIC' : 'US' })),
      setHidEnabled: (hidEnabled) => set({ hidEnabled }),
      setShowSimulator: (showSimulator) => set({ showSimulator }),
      setDestination: (destination, subtitle) => set({ destination, destinationSubtitle: subtitle ?? null }),
      clearDestination: () => set({ destination: null, destinationSubtitle: null }),
      setLastKey: (lastKey) => set({ lastKey }),
      setTextEditing: (textEditing) => set({ textEditing }),
    }),
    {
      name: 'wheely-settings',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        theme: s.theme,
        volume: s.volume,
        voiceWake: s.voiceWake,
        visorContrast: s.visorContrast,
        units: s.units,
        hidEnabled: s.hidEnabled,
        showSimulator: s.showSimulator,
      }),
    },
  ),
);
