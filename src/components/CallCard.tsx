import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { useCallerPhoto } from '../services/callerPhoto';
import { callInputBlocked, useCallStore, type CallFocus } from '../store/callStore';
import { mediaCardHeight, radius, spacing, type, useTheme } from '../theme/tokens';
import type { CallView } from './CallSection';
import { Focusable } from './Focusable';

type Props = {
  /** May trail the store briefly while the colour wash covers the card. */
  view: CallView;
  /** The tall main-menu card with the caller's photo. */
  large?: boolean;
  /** Stands in for the media card on map screens, so it takes the same size. */
  inMediaSlot?: boolean;
};

/** The call buttons are highlighted from the call store, so they work on every screen. */
function useCallButtonFocus(): FocusApi {
  const focus = useCallStore((s) => s.focus);
  const setFocus = useCallStore((s) => s.setFocus);
  const focusedId = focus ? `call-${focus}` : null;
  return {
    focusedId,
    focus: (id) => setFocus(id.replace('call-', '') as CallFocus),
    isFocused: (id) => focusedId === id,
  };
}

function Avatar({ name, number }: { name: string; number: string }) {
  const { colors } = useTheme();
  const photo = useCallerPhoto(number);
  const size = 168;
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] ?? '')
    .join('')
    .toUpperCase();

  return (
    <View
      style={{
        width: size,
        height: size,
        flexShrink: 1,
        borderRadius: radius.full,
        overflow: 'hidden',
        backgroundColor: colors.primaryContainer,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: size, height: size }} />
      ) : (
        <Text style={[type.displayLgMobile, { color: colors.onPrimaryContainer }]}>{initials}</Text>
      )}
    </View>
  );
}

/** Caller ID with Answer / Hang up. */
export function CallCard({ view, large = false, inMediaSlot = false }: Props) {
  const { colors } = useTheme();
  const focus = useCallButtonFocus();
  const name = useCallStore((s) => s.name);
  const number = useCallStore((s) => s.number);
  const answeredAt = useCallStore((s) => s.answeredAt);
  const [now, setNow] = useState(Date.now);
  // Keeps the duration on screen while the card fades out after hanging up.
  const startRef = useRef(answeredAt);
  if (answeredAt != null) startRef.current = answeredAt;
  const start = startRef.current;

  useEffect(() => {
    if (answeredAt == null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [answeredAt]);

  const seconds = start == null ? 0 : Math.max(0, Math.floor((now - start) / 1000));
  const outgoing = useCallStore((s) => s.outgoing);
  const problem = useCallStore((s) => s.problem);
  const heading =
    problem ??
    (view === 'incoming'
      ? 'Incoming call'
      : `${outgoing ? 'Outgoing call' : 'On call'} • ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);

  const button = (
    action: 'answer' | 'hangup',
    label: string,
    icon: keyof typeof MaterialIcons.glyphMap,
    backgroundColor: string,
    color: string,
  ) => (
    <Focusable
      id={`call-${action}`}
      focus={focus}
      onPress={() => {
        if (!callInputBlocked()) useCallStore.getState()[action === 'answer' ? 'answer' : 'end']();
      }}
      accessibilityLabel={label}
      style={{
        // Big enough to hit by hand: the media slot's full height, and wider
        // once Hang up is the only button.
        ...(large
          ? { flex: 1, height: 112 }
          : {
              width: view === 'incoming' ? 96 : 140,
              ...(inMediaSlot ? { alignSelf: 'stretch' as const } : { height: 68 }),
            }),
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor,
      }}
    >
      <MaterialIcons name={icon} size={large ? 36 : 26} color={color} />
      <Text style={[large ? type.labelLg : type.labelSm, { color }]}>{label.toUpperCase()}</Text>
    </Focusable>
  );

  const buttons = (
    <>
      {view === 'incoming' && button('answer', 'Answer', 'call', colors.success, colors.onSuccess)}
      {button('hangup', view === 'incoming' ? 'Decline' : 'Hang up', 'call-end', colors.error, colors.onError)}
    </>
  );

  const frame = {
    borderRadius: large ? radius.xl : radius.lg,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.success,
  };

  if (large) {
    return (
      <View style={[frame, { flex: 1, padding: spacing.md, gap: spacing.sm }]}>
        <View style={{ flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.xs }}>
          <Avatar name={name} number={number} />
          <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>{heading}</Text>
          <Text style={[type.headlineMd, { color: colors.onSurface }]} numberOfLines={1}>{name}</Text>
          <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{number}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>{buttons}</View>
      </View>
    );
  }

  return (
    <View
      style={[
        frame,
        {
          paddingHorizontal: spacing.md,
          paddingVertical: inMediaSlot ? spacing.sm : spacing.xs,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
        },
        inMediaSlot && { height: mediaCardHeight, borderRadius: radius.xl },
      ]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{heading}</Text>
        <Text style={[type.titleMd, { color: colors.onSurface }]} numberOfLines={1}>{name}</Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{number}</Text>
      </View>
      {buttons}
    </View>
  );
}
