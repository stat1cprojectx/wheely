import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { BikeState } from '../input/bikeButtons';

export type ThemeMode = 'dark' | 'light';
export type UnitMode = 'US' | 'METRIC';

export type SavedPlace = {
  id: string;
  label: string;
  name: string;
  subtitle?: string;
  latitude: number;
  longitude: number;
};

export type Contact = { name: string; number: string };
export type Favourite = Contact & { id: string };
export const MAX_FAVOURITES = 5;

type AppState = {
  favourites: Favourite[];
  /** Last person called from Wheely. */
  lastContact: Contact | null;
  /** Preferred music app, started by Play when nothing was paused from Wheely. */
  musicApp: { id: string; label: string } | null;
  setMusicApp: (app: { id: string; label: string }) => void;
  buttonSounds: boolean;
  toggleButtonSounds: () => void;
  /** Shared by the home and navigation media cards; not saved. */
  mediaPlaying: boolean;
  /** Music has been started this session; until then map screens only offer PLAY SONGS. */
  mediaStarted: boolean;
  addFavourite: (contact: Contact) => void;
  replaceFavourite: (id: string, contact: Contact) => void;
  removeFavourite: (id: string) => void;
  setLastContact: (contact: Contact) => void;
  setMediaPlaying: (playing: boolean) => void;
  toggleMedia: () => void;
  theme: ThemeMode;
  volume: number;
  voiceWake: boolean;
  visorContrast: boolean;
  units: UnitMode;
  hidEnabled: boolean;
  /** Off route: take the new route at once, or ask first. */
  autoReroute: boolean;
  showSimulator: boolean;
  destination: string | null;
  destinationSubtitle: string | null;
  destinationLatitude: number | null;
  destinationLongitude: number | null;
  homePlace: SavedPlace | null;
  workPlace: SavedPlace | null;
  lastKey: string | null;
  textEditing: boolean;
  /** Connection to the bike's buttons; null when unused. Not saved. */
  bikeState: BikeState | null;
  setBikeState: (state: BikeState | null) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setVolume: (value: number) => void;
  adjustVolume: (delta: number) => void;
  toggleVoiceWake: () => void;
  toggleVisorContrast: () => void;
  toggleUnits: () => void;
  toggleAutoReroute: () => void;
  setHidEnabled: (enabled: boolean) => void;
  setShowSimulator: (show: boolean) => void;
  setDestination: (destination: string, subtitle?: string, coords?: { latitude: number; longitude: number } | null) => void;
  clearDestination: () => void;
  saveHomePlace: (place: SavedPlace | null) => void;
  saveWorkPlace: (place: SavedPlace | null) => void;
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
      autoReroute: true,
      showSimulator: false,
      destination: null,
      destinationSubtitle: null,
      destinationLatitude: null,
      destinationLongitude: null,
      homePlace: null,
      workPlace: null,
      lastKey: null,
      textEditing: false,
      bikeState: null,
      favourites: [],
      lastContact: null,
      mediaPlaying: false,
      musicApp: null,
      setMusicApp: (musicApp) => set({ musicApp }),
      buttonSounds: true,
      toggleButtonSounds: () => set((s) => ({ buttonSounds: !s.buttonSounds })),
      mediaStarted: false,
      addFavourite: ({ name, number }) =>
        set((s) =>
          s.favourites.length >= MAX_FAVOURITES
            ? s
            : { favourites: [...s.favourites, { id: String(Date.now()), name, number }] },
        ),
      replaceFavourite: (id, { name, number }) =>
        set((s) => ({ favourites: s.favourites.map((f) => (f.id === id ? { id, name, number } : f)) })),
      removeFavourite: (id) => set((s) => ({ favourites: s.favourites.filter((f) => f.id !== id) })),
      setLastContact: (lastContact) => set({ lastContact }),
      setMediaPlaying: (mediaPlaying) => set((s) => ({ mediaPlaying, mediaStarted: s.mediaStarted || mediaPlaying })),
      toggleMedia: () => set((s) => ({ mediaPlaying: !s.mediaPlaying, mediaStarted: true })),
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setVolume: (value) => set({ volume: Math.min(100, Math.max(0, value)) }),
      adjustVolume: (delta) => set((s) => ({ volume: Math.min(100, Math.max(0, s.volume + delta)) })),
      toggleVoiceWake: () => set((s) => ({ voiceWake: !s.voiceWake })),
      toggleVisorContrast: () => set((s) => ({ visorContrast: !s.visorContrast })),
      toggleUnits: () => set((s) => ({ units: s.units === 'US' ? 'METRIC' : 'US' })),
      toggleAutoReroute: () => set((s) => ({ autoReroute: !s.autoReroute })),
      setHidEnabled: (hidEnabled) => set({ hidEnabled }),
      setShowSimulator: (showSimulator) => set({ showSimulator }),
      setDestination: (destination, subtitle, coords) =>
        set({
          destination,
          destinationSubtitle: subtitle ?? null,
          destinationLatitude: coords?.latitude ?? null,
          destinationLongitude: coords?.longitude ?? null,
        }),
      clearDestination: () =>
        set({ destination: null, destinationSubtitle: null, destinationLatitude: null, destinationLongitude: null }),
      saveHomePlace: (homePlace) => set({ homePlace }),
      saveWorkPlace: (workPlace) => set({ workPlace }),
      setLastKey: (lastKey) => set({ lastKey }),
      setTextEditing: (textEditing) => set({ textEditing }),
      setBikeState: (bikeState) => set({ bikeState }),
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
        autoReroute: s.autoReroute,
        showSimulator: s.showSimulator,
        homePlace: s.homePlace,
        workPlace: s.workPlace,
        favourites: s.favourites,
        lastContact: s.lastContact,
        musicApp: s.musicApp,
        buttonSounds: s.buttonSounds,
      }),
    },
  ),
);
