import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { DIM, EASING, lockSlide, SLIDE_MS } from '../navigation/transitions';

type Layer = { viewKey: string; depth: number; empty: boolean; children: ReactNode };

type Props = {
  viewKey: string;
  /** Deeper views are "forward": opening one slides the current view off to the left. */
  depth: number;
  /** Nothing to draw here; whatever is behind this component is the view. */
  empty?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  background?: string;
};

/** Screen-style slide between views that live inside one screen. */
export function SlideSwap({ viewKey, depth, empty = false, children, style, background }: Props) {
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const [state, setState] = useState(() => ({
    viewKey,
    leaving: null as Layer | null,
    progress: new Animated.Value(1),
  }));
  const entering: Layer = { viewKey, depth, empty, children };
  // The last committed view, which is what slides away on the next change.
  const last = useRef(entering);

  if (state.viewKey !== viewKey) {
    setState({ viewKey, leaving: last.current, progress: new Animated.Value(0) });
  }

  useEffect(() => {
    if (state.viewKey === viewKey) last.current = entering;
  });

  const { leaving, progress } = state;

  useEffect(() => {
    if (!leaving) return;
    lockSlide();
    const slide = Animated.timing(progress, { toValue: 1, duration: SLIDE_MS, easing: EASING, useNativeDriver: true });
    slide.start(({ finished }) => {
      if (finished) setState((s) => ({ ...s, leaving: null }));
    });
    // A change mid-slide must not let the old one finish the new one early.
    return () => slide.stop();
  }, [leaving, progress]);

  const range = (from: number, to: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] });

  const layer = (item: Layer, isLeaving: boolean) => {
    let zIndex = 1;
    let outer = 0 as number | Animated.AnimatedInterpolation<number>;
    let inner = 0 as number | Animated.AnimatedInterpolation<number>;
    let shade = 0 as number | Animated.AnimatedInterpolation<number>;
    if (leaving) {
      const forward = depth > leaving.depth;
      // Whichever view has something to draw does the moving.
      const slides = forward ? !leaving.empty : !empty;
      if (slides) {
        // Forward: the old view slides off. Back: it slides in again from the left.
        const onTop = forward ? isLeaving : !isLeaving;
        if (onTop) {
          zIndex = 2;
          outer = forward ? range(0, -window.width) : range(-window.width, 0);
        } else if (!item.empty) {
          shade = forward ? range(DIM, 0) : range(0, DIM);
        }
      } else if (!item.empty) {
        // Nothing to slide on one side, so move this view's edge instead.
        zIndex = 2;
        outer = forward ? range(width, 0) : range(0, width);
        inner = forward ? range(-width, 0) : range(0, -width);
        shade = forward ? range(DIM, 0) : range(0, DIM);
      }
    }

    return (
      <Animated.View
        key={item.viewKey}
        pointerEvents={isLeaving ? 'none' : 'box-none'}
        // Moved as one image, which is cheaper. Not for maps.
        renderToHardwareTextureAndroid={!!leaving && item.viewKey !== 'map'}
        style={[StyleSheet.absoluteFill, { zIndex, overflow: inner === 0 ? 'visible' : 'hidden', transform: [{ translateX: outer }] }]}
      >
        <Animated.View
          pointerEvents="box-none"
          style={{ flex: 1, backgroundColor: item.empty ? undefined : background, transform: [{ translateX: inner }] }}
        >
          {item.children}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { zIndex: 100, backgroundColor: '#000', opacity: shade }]}
          />
        </Animated.View>
      </Animated.View>
    );
  };

  return (
    <View pointerEvents="box-none" style={style} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {leaving && leaving.viewKey !== viewKey && layer(leaving, true)}
      {layer(entering, false)}
    </View>
  );
}
