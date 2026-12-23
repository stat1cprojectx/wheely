import { create } from 'zustand';
import { useAppStore } from './appStore';

/** 'dialer' = the phone app is open; only the call card states are shown in Wheely. */
export type CallStatus = 'idle' | 'incoming' | 'active' | 'dialer';

/** Presses this soon after the call card changes are treated as accidental repeats. */
const INPUT_GUARD_MS = 1000;

type CallState = {
  status: CallStatus;
  name: string;
  number: string;
  answeredAt: number | null;
  /** Music was playing when the call started, so it resumes afterwards. */
  resumeMedia: boolean;
  /** Last time the call card appeared, changed or closed. */
  changedAt: number;
  ring: (name: string, number: string) => void;
  answer: () => void;
  openDialer: () => void;
  /** Hang up, decline, or return from the phone app. */
  end: () => void;
};

function pauseMedia() {
  const { mediaPlaying, setMediaPlaying } = useAppStore.getState();
  setMediaPlaying(false);
  return mediaPlaying;
}

export const useCallStore = create<CallState>()((set, get) => ({
  status: 'idle',
  name: '',
  number: '',
  answeredAt: null,
  resumeMedia: false,
  changedAt: 0,
  ring: (name, number) => {
    const { status, resumeMedia } = get();
    if (status === 'incoming' || status === 'active') return;
    set({
      status: 'incoming',
      name,
      number,
      answeredAt: null,
      resumeMedia: status === 'dialer' ? resumeMedia : pauseMedia(),
      changedAt: Date.now(),
    });
  },
  answer: () => {
    if (get().status !== 'incoming') return;
    set({ status: 'active', answeredAt: Date.now(), changedAt: Date.now() });
  },
  openDialer: () => {
    if (get().status !== 'idle') return;
    set({ status: 'dialer', resumeMedia: pauseMedia() });
  },
  end: () => {
    const { status, resumeMedia, changedAt } = get();
    if (status === 'idle') return;
    if (resumeMedia) useAppStore.getState().setMediaPlaying(true);
    set({
      status: 'idle',
      answeredAt: null,
      resumeMedia: false,
      // Coming back from the phone app closes no card, so it needs no guard.
      changedAt: status === 'dialer' ? changedAt : Date.now(),
    });
  },
}));

export const callInputBlocked = () => Date.now() - useCallStore.getState().changedAt < INPUT_GUARD_MS;
