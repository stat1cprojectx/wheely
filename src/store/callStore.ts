import { create } from 'zustand';
import { useAppStore } from './appStore';

/** 'dialer' = the phone app is open; Wheely shows no call card for it. */
export type CallStatus = 'idle' | 'incoming' | 'active' | 'dialer';
/** Call button the bike controls are on; null = on something else on screen. */
export type CallFocus = 'answer' | 'hangup' | null;

/** Presses this soon after the call card changes are treated as accidental repeats. */
const INPUT_GUARD_MS = 1000;

type CallState = {
  status: CallStatus;
  focus: CallFocus;
  name: string;
  number: string;
  answeredAt: number | null;
  /** Counts incoming calls, so listeners can react once per call. */
  ringId: number;
  /** Music was playing when the call started, so it resumes afterwards. */
  resumeMedia: boolean;
  /** Last time the call card appeared, changed or closed. */
  changedAt: number;
  setFocus: (focus: CallFocus) => void;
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
  focus: null,
  name: '',
  number: '',
  answeredAt: null,
  ringId: 0,
  resumeMedia: false,
  changedAt: 0,
  setFocus: (focus) => set({ focus }),
  ring: (name, number) => {
    const { status, resumeMedia, ringId } = get();
    if (status === 'incoming' || status === 'active') return;
    set({
      status: 'incoming',
      focus: 'answer',
      name,
      number,
      answeredAt: null,
      ringId: ringId + 1,
      resumeMedia: status === 'dialer' ? resumeMedia : pauseMedia(),
      changedAt: Date.now(),
    });
  },
  answer: () => {
    if (get().status !== 'incoming') return;
    set({ status: 'active', focus: 'hangup', answeredAt: Date.now(), changedAt: Date.now() });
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
      focus: null,
      answeredAt: null,
      resumeMedia: false,
      // Coming back from the phone app closes no card, so it needs no guard.
      changedAt: status === 'dialer' ? changedAt : Date.now(),
    });
  },
}));

/** Ringing or on a call, as opposed to idle or away in the phone app. */
export const isCallLive = (status: CallStatus) => status === 'incoming' || status === 'active';

export const callInputBlocked = () => Date.now() - useCallStore.getState().changedAt < INPUT_GUARD_MS;

/**
 * Call this first in every Android Back handler. Back belongs to a live call,
 * and a repeat press right after hanging up must not also leave the screen.
 */
export function consumeCallBack() {
  const { status, end } = useCallStore.getState();
  if (callInputBlocked()) return true;
  if (!isCallLive(status)) return false;
  end();
  return true;
}
