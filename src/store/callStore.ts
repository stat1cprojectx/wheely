import { create } from 'zustand';
import { phoneCalls } from '../services/phone';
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
  /** A call on the phone itself, as opposed to one from the test pad. */
  real: boolean;
  outgoing: boolean;
  /** Android refused Answer or Hang up. */
  problem: string | null;
  /** Who Wheely has just dialled; Android doesn't report outgoing numbers. */
  dialled: { name: string; number: string; at: number } | null;
  setFocus: (focus: CallFocus) => void;
  setDialled: (contact: { name: string; number: string }) => void;
  ring: (name: string | null, number: string | null, real?: boolean) => void;
  answer: () => void;
  openDialer: () => void;
  /** Hang up, decline, or return from the phone app. */
  end: () => void;
  /** The phone reports a call in progress: answered, or outgoing. */
  phoneConnected: (name: string | null, number: string | null) => void;
  /** The phone reports that no call is left. */
  phoneIdle: () => void;
};

/** A dialled contact only names a call that starts this soon afterwards. */
const DIALLED_MS = 15000;
const UNKNOWN_CALLER = 'Unknown number';

function pauseMedia() {
  const { mediaPlaying, setMediaPlaying } = useAppStore.getState();
  setMediaPlaying(false);
  return mediaPlaying;
}

export const useCallStore = create<CallState>()((set, get) => {
  /** Closes the call card and brings the music back. */
  const finish = () => {
    const { status, resumeMedia, changedAt } = get();
    if (status === 'idle') return;
    if (resumeMedia) useAppStore.getState().setMediaPlaying(true);
    set({
      status: 'idle',
      focus: null,
      answeredAt: null,
      resumeMedia: false,
      real: false,
      outgoing: false,
      problem: null,
      dialled: null,
      // Coming back from the phone app closes no card, so it needs no guard.
      changedAt: status === 'dialer' ? changedAt : Date.now(),
    });
  };

  return {
    status: 'idle',
    focus: null,
    name: '',
    number: '',
    answeredAt: null,
    ringId: 0,
    resumeMedia: false,
    changedAt: 0,
    real: false,
    outgoing: false,
    problem: null,
    dialled: null,
    setFocus: (focus) => set({ focus }),
    setDialled: (contact) => set({ dialled: { ...contact, at: Date.now() } }),
    ring: (name, number, real = false) => {
      const { status, resumeMedia, ringId } = get();
      if (status === 'active') return;
      if (status === 'incoming') {
        // The number can follow the first report.
        if (real && number) set({ name: name ?? UNKNOWN_CALLER, number });
        return;
      }
      set({
        status: 'incoming',
        focus: 'answer',
        name: name ?? UNKNOWN_CALLER,
        number: number ?? '',
        answeredAt: null,
        ringId: ringId + 1,
        resumeMedia: status === 'dialer' ? resumeMedia : pauseMedia(),
        real,
        outgoing: false,
        problem: null,
        changedAt: Date.now(),
      });
    },
    answer: () => {
      const { status, real } = get();
      if (status !== 'incoming') return;
      if (real) {
        // The card changes when the phone reports the call as answered.
        set({ changedAt: Date.now(), problem: phoneCalls()?.answer() ? null : 'Answer on the phone' });
        return;
      }
      set({ status: 'active', focus: 'hangup', answeredAt: Date.now(), changedAt: Date.now() });
    },
    openDialer: () => {
      if (get().status !== 'idle') return;
      set({ status: 'dialer', resumeMedia: pauseMedia() });
    },
    end: () => {
      const { status, real } = get();
      if (real && isCallLive(status)) {
        set({ changedAt: Date.now(), problem: phoneCalls()?.hangUp() ? null : 'Hang up on the phone' });
        return;
      }
      finish();
    },
    phoneConnected: (name, number) => {
      const { status, resumeMedia, dialled } = get();
      if (status === 'active') return;
      if (status === 'incoming') {
        set({ status: 'active', focus: 'hangup', answeredAt: Date.now(), problem: null, changedAt: Date.now() });
        return;
      }
      const recent = dialled && Date.now() - dialled.at < DIALLED_MS ? dialled : null;
      set({
        status: 'active',
        focus: 'hangup',
        name: recent?.name ?? name ?? UNKNOWN_CALLER,
        number: recent?.number ?? number ?? '',
        answeredAt: Date.now(),
        resumeMedia: status === 'dialer' ? resumeMedia : pauseMedia(),
        real: true,
        outgoing: true,
        problem: null,
        dialled: null,
        changedAt: Date.now(),
      });
    },
    phoneIdle: () => {
      const { status, real } = get();
      if (real && isCallLive(status)) finish();
    },
  };
});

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
