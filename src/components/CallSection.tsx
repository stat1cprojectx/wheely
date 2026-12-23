import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Text, View } from 'react-native';
import type { CallStatus } from '../store/callStore';
import { radius, type, useTheme } from '../theme/tokens';

const FADE_IN_MS = 300;
const HOLD_MS = 500;
const FADE_OUT_MS = 500;

export type CallView = 'incoming' | 'active';
type Flash = 'accepted' | 'ended';

type Props = {
  status: CallStatus;
  /** Calls only take over this section on the ride screens. */
  enabled: boolean;
  renderCall: (view: CallView) => ReactNode;
  media: ReactNode;
};

/**
 * The media / call section of a ride. Answering washes it green and hanging up
 * washes it red; the content underneath is swapped while the colour is solid.
 */
export function CallSection({ status, enabled, renderCall, media }: Props) {
  const { colors } = useTheme();
  const target: CallView | 'idle' = status === 'incoming' || status === 'active' ? status : 'idle';
  const [shown, setShown] = useState(target);
  const [flash, setFlash] = useState<Flash | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const previousRef = useRef(target);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = target;
    const next: Flash | null =
      previous === 'incoming' && target === 'active'
        ? 'accepted'
        : previous !== 'idle' && target === 'idle'
          ? 'ended'
          : null;

    opacity.stopAnimation();
    if (!next || !enabledRef.current) {
      opacity.setValue(0);
      setFlash(null);
      setShown(target);
      return;
    }

    setFlash(next);
    Animated.timing(opacity, { toValue: 1, duration: FADE_IN_MS, useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return;
      setShown(target);
      Animated.sequence([
        Animated.delay(HOLD_MS),
        Animated.timing(opacity, { toValue: 0, duration: FADE_OUT_MS, useNativeDriver: true }),
      ]).start((result) => {
        if (result.finished) setFlash(null);
      });
    });
  }, [opacity, target]);

  const accepted = flash === 'accepted';

  return (
    <View>
      {enabled && shown !== 'idle' ? renderCall(shown) : media}
      {enabled && flash && (
        <Animated.View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            inset: 0,
            opacity,
            borderRadius: radius.lg,
            backgroundColor: accepted ? colors.success : colors.error,
            alignItems: 'center',
            justifyContent: 'center',
            // Above the highlighted button, which is raised on Android.
            zIndex: 10,
            elevation: 10,
            shadowColor: 'transparent',
          }}
        >
          <Text style={[type.titleLg, { color: accepted ? colors.onSuccess : colors.onError }]}>
            {accepted ? 'Call accepted' : 'Call ended'}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}
