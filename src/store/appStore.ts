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

/** A place the rider added. `name` is the maps name; `customName` is what the rider called it. */
export type CustomPlace = {
  id: string;
  name: string;
  customName?: string;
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
  /** Experimental: colour the app from the song's cover. */
  albumTheme: boolean;
  toggleAlbumTheme: () => void;
  /** The current cover's main colour. Not saved. */
  albumAccent: string | null;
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
  /** Any number of them; sorted by name where shown. */
  savedPlaces: CustomPlace[];
  addSavedPlace: (place: CustomPlace) => void;
  updateSavedPlace: (id: string, changes: Partial<Omit<CustomPlace, 'id'>>) => void;
  removeSavedPlace: (id: string) => void;
  lastKey: string | null;
  textEditing: boolean;
  /** Connection to the bike's buttons; null when unused. Not saved. */
  bikeState: BikeState | null;
  setBikeState: (state: BikeState | null) => void;
  /** The latest steps of the bike button setup, newest last. Not saved. */
  bikeSteps: string[];
  addBikeStep: (step: string) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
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
      savedPlaces: [],
      addSavedPlace: (place) => set((s) => ({ savedPlaces: [...s.savedPlaces, place] })),
      updateSavedPlace: (id, changes) =>
        set((s) => ({ savedPlaces: s.savedPlaces.map((p) => (p.id === id ? { ...p, ...changes } : p)) })),
      removeSavedPlace: (id) => set((s) => ({ savedPlaces: s.savedPlaces.filter((p) => p.id !== id) })),
      lastKey: null,
      textEditing: false,
      bikeState: null,
      bikeSteps: [],
      addBikeStep: (step) => set((s) => ({ bikeSteps: [...s.bikeSteps, step].slice(-6) })),
      favourites: [],
      lastContact: null,
      mediaPlaying: false,
      musicApp: null,
      setMusicApp: (musicApp) => set({ musicApp }),
      buttonSounds: true,
      albumTheme: false,
      toggleAlbumTheme: () => set((s) => ({ albumTheme: !s.albumTheme })),
      albumAccent: null,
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
        units: s.units,
        hidEnabled: s.hidEnabled,
        autoReroute: s.autoReroute,
        showSimulator: s.showSimulator,
        homePlace: s.homePlace,
        workPlace: s.workPlace,
        savedPlaces: s.savedPlaces,
        favourites: s.favourites,
        lastContact: s.lastContact,
        musicApp: s.musicApp,
        buttonSounds: s.buttonSounds,
        albumTheme: s.albumTheme,
      }),
    },
  ),
);
