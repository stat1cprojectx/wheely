import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { getOptionalNativeModule } from '../config/runtime';
import type { ButtonEvent } from '../input/types';
import { useAppStore } from '../store/appStore';
import { isCallLive, useCallStore } from '../store/callStore';

export type MusicApp = { id: string; label: string };
/** `art` is the cover's file and `tint` its darkened colour; empty without a cover. */
// `accent` is missing from builds made before Preview 13.
export type Track = { title: string; artist: string; art: string; tint: string; accent?: string };
type Volume = { level: number; max: number };

type NativeMedia = {
  click: (name: 'move' | 'select' | 'back') => void;
  isPlaying: () => boolean;
  send: (key: 'play' | 'pause' | 'next' | 'previous') => void;
  musicApps: () => Promise<MusicApp[]>;
  startPlayback: (id: string) => Promise<boolean>;
  // Missing from builds made before Preview 8.
  hasSongAccess?: () => boolean;
  openSongAccessSettings?: () => boolean;
  nowPlaying?: () => Track | null;
  volume?: () => Volume;
  setVolume?: (level: number) => number;
};

/** Null in Expo Go and in builds made before the module existed. */
export const mediaModule = () =>
  Platform.OS === 'android' ? getOptionalNativeModule<NativeMedia>('WheelyMedia') : null;

/** `picker`: the music app list is open, to play afterwards or just to choose. */
export const useMediaStore = create<{
  status: string | null;
  picker: 'play' | 'settings' | null;
  track: Track | null;
  /** Whether song names can be read; null where they never can (Expo Go). */
  songAccess: boolean | null;
}>()(() => ({
  status: null,
  picker: null,
  track: null,
  songAccess: null,
}));

/** The phone takes a moment to reflect a command; trust the card meanwhile. */
const SETTLE_MS = 2000;
const ERROR_MS = 4000;

let voiceListening = false;
let pausedByUs = false;
let settlingUntil = 0;
let starting = false;
let resumeCheck: ReturnType<typeof setTimeout> | undefined;
let statusTimer: ReturnType<typeof setTimeout> | undefined;

/** Clicks would be picked up by the microphone during voice search. */
export function setVoiceListening(listening: boolean) {
  voiceListening = listening;
}

export function playClick(event: ButtonEvent) {
  if (voiceListening || !useAppStore.getState().buttonSounds) return;
  mediaModule()?.click(event === 'enter' ? 'select' : event === 'back' ? 'back' : 'move');
}

function setStatus(status: string | null, clearAfter?: number) {
  clearTimeout(statusTimer);
  useMediaStore.setState({ status });
  if (clearAfter) statusTimer = setTimeout(() => useMediaStore.setState({ status: null }), clearAfter);
}

function show(playing: boolean) {
  settlingUntil = Date.now() + SETTLE_MS;
  useAppStore.getState().setMediaPlaying(playing);
}

function syncTrack(media: NativeMedia) {
  if (!media.hasSongAccess || !media.nowPlaying) return;
  const songAccess = media.hasSongAccess();
  const track = songAccess ? media.nowPlaying() : null;
  const last = useMediaStore.getState();
  const same =
    songAccess === last.songAccess &&
    track?.title === last.track?.title &&
    track?.artist === last.track?.artist &&
    track?.art === last.track?.art;
  if (same) return;
  useMediaStore.setState({ songAccess, track });
  useAppStore.setState({ albumAccent: track?.accent || null });
}

export function openSongAccessSettings() {
  mediaModule()?.openSongAccessSettings?.();
}

/**
 * The phone's media volume. `change` moves it by about one press of the phone's
 * own volume keys. Expo Go has no module, so there the slider only moves.
 */
export function useMediaVolume() {
  const read = () => mediaModule()?.volume?.() ?? null;
  const [volume, setVolume] = useState<Volume>(() => read() ?? { level: 8, max: 15 });

  // The phone's volume keys and headset change it too.
  useEffect(() => {
    const timer = setInterval(() => {
      const next = read();
      if (next) setVolume((old) => (old.level === next.level && old.max === next.max ? old : next));
    }, 500);
    return () => clearInterval(timer);
  }, []);

  const apply = (level: number, max: number) => {
    const target = Math.min(max, Math.max(0, Math.round(level)));
    setVolume({ level: mediaModule()?.setVolume?.(target) ?? target, max });
  };

  return {
    fraction: volume.max > 0 ? volume.level / volume.max : 0,
    setFraction: (fraction: number) => apply(fraction * volume.max, volume.max),
    change: (direction: 1 | -1) => {
      const now = read() ?? volume;
      apply(now.level + direction * Math.max(1, Math.round(now.max / 15)), now.max);
    },
  };
}

/** Makes the card match what the phone is really doing. */
export function syncPlaying() {
  const media = mediaModule();
  if (media) syncTrack(media);
  if (!media || starting || Date.now() < settlingUntil) return;
  const playing = media.isPlaying();
  if (playing) pausedByUs = false;
  if (playing !== useAppStore.getState().mediaPlaying) useAppStore.getState().setMediaPlaying(playing);
}

export function openMusicPicker(purpose: 'play' | 'settings') {
  useMediaStore.setState({ picker: purpose });
}

/** True if there was a list to close, so Back stops there. */
export function closeMusicPicker() {
  if (!useMediaStore.getState().picker) return false;
  useMediaStore.setState({ picker: null });
  return true;
}

export function chooseMusicApp(app: MusicApp) {
  const purpose = useMediaStore.getState().picker;
  useAppStore.getState().setMusicApp(app);
  closeMusicPicker();
  if (purpose === 'play') void startPreferred();
}

async function startPreferred() {
  const media = mediaModule();
  if (!media || starting) return;
  const app = useAppStore.getState().musicApp;
  if (!app) return openMusicPicker('play');
  starting = true;
  setStatus(`Starting ${app.label}…`);
  let playing = false;
  try {
    playing = await media.startPlayback(app.id);
  } catch {
    // Reported below like any other failure.
  }
  starting = false;
  if (playing) {
    setStatus(null);
    show(true);
    return;
  }
  setStatus(`Couldn't start ${app.label}`, ERROR_MS);
  // Uninstalled since it was chosen: ask again.
  const apps = await media.musicApps().catch(() => null);
  if (apps && !apps.some((other) => other.id === app.id)) openMusicPicker('play');
}

/** The phone's answer, or the card's while a command is still taking effect. */
function playingNow(media: NativeMedia) {
  return Date.now() < settlingUntil ? useAppStore.getState().mediaPlaying : media.isPlaying();
}

export function togglePlayback() {
  const media = mediaModule();
  // Expo Go has nothing to control, so the button only changes its icon.
  if (!media) return useAppStore.getState().toggleMedia();
  if (starting) return;
  clearTimeout(resumeCheck);
  if (playingNow(media)) {
    media.send('pause');
    pausedByUs = true;
    show(false);
    return;
  }
  if (!pausedByUs) {
    void startPreferred();
    return;
  }
  // Resume what was just paused, whichever app that was.
  pausedByUs = false;
  media.send('play');
  show(true);
  resumeCheck = setTimeout(() => {
    // That app has gone, so fall back to the preferred one.
    if (!media.isPlaying() && !isCallLive(useCallStore.getState().status)) void startPreferred();
  }, SETTLE_MS);
}

/** Next and previous do nothing while there is no music. */
export function skipTrack(direction: 'next' | 'previous') {
  const media = mediaModule();
  if (!media || starting) return;
  if (playingNow(media)) media.send(direction);
}
