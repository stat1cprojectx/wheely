import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { SLIDE_MS } from './transitions';

/** False until a newly opened view has finished sliding in. */
export function useAfterSlide() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDone(true), SLIDE_MS + 100);
    return () => clearTimeout(timer);
  }, []);
  return done;
}

/** True while this screen is moving. */
export function useSliding() {
  const navigation = useNavigation();
  const [sliding, setSliding] = useState(false);
  useEffect(() => {
    const events = navigation as unknown as {
      addListener: (event: 'transitionStart' | 'transitionEnd', cb: () => void) => () => void;
    };
    const stopStart = events.addListener('transitionStart', () => setSliding(true));
    const stopEnd = events.addListener('transitionEnd', () => setSliding(false));
    return () => {
      stopStart();
      stopEnd();
    };
  }, [navigation]);
  return sliding;
}
