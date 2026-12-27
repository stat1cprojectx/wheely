/**
 * The bike sometimes moves to its own screen by itself (seen after voice
 * searches and in the main menu). The link stays up but presses stop reaching
 * the phone, so the buttons are asked for again: first the phone screen alone,
 * then the whole button setup, which is what brought them back by hand.
 */

/** How long the bike has to confirm before the next thing is tried. */
export const CONFIRM_MS = 2000;
/** At most this many tries in the window, so app and bike cannot keep flipping. */
export const MAX_TRIES = 6;
export const WINDOW_MS = 60000;

type Actions = {
  askForScreen: () => void;
  runSetup: () => void;
  log: (text: string) => void;
};

export function createScreenReclaim({ askForScreen, runSetup, log }: Actions) {
  let away = false;
  let settingUp = false;
  /** Tries since the bike was last on the phone screen. */
  let attempt = 0;
  let tries: number[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const wait = (delay: number, action: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      action();
    }, delay);
  };

  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  function reclaim() {
    // A running setup asks for the screen itself; look again when it ends.
    if (!away || settingUp) return;
    const now = Date.now();
    tries = tries.filter((at) => now - at < WINDOW_MS);
    if (tries.length >= MAX_TRIES) {
      log('bike screen: too many tries, waiting');
      return wait(tries[0] + WINDOW_MS - now, reclaim);
    }
    tries.push(now);
    // Ask first, then alternate with a full setup.
    if (attempt++ % 2 === 0) {
      log('bike screen: asking for the buttons back');
      askForScreen();
    } else {
      log('bike screen: running button setup');
      runSetup();
    }
    wait(CONFIRM_MS, reclaim);
  }

  return {
    isAway: () => away,
    /** The bike says it shows its own screen. */
    left() {
      away = true;
      if (!timer) reclaim();
    },
    /** The bike says it shows the phone screen, or sent a normal press. */
    back() {
      if (!away) return;
      away = false;
      attempt = 0;
      stop();
      log('bike screen: buttons are back');
    },
    /** Every setup step, to know whether one is under way. */
    setupStep(step: string) {
      settingUp = !/^(Ready|Failed)/.test(step);
      if (settingUp) stop();
      else if (away) wait(CONFIRM_MS, reclaim);
    },
    /** The link is gone; the next connection starts clean. */
    reset() {
      away = false;
      settingUp = false;
      attempt = 0;
      tries = [];
      stop();
    },
  };
}
