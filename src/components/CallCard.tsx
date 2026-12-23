import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import { useCallStore } from '../store/callStore';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import type { CallView } from './CallSection';
import { Focusable } from './Focusable';

type Props = {
  focus: FocusApi;
  /** May trail the store briefly while the colour wash covers the card. */
  status: CallView;
  onAnswer: () => void;
  onHangUp: () => void;
};

/** Caller ID that takes the media card's place during a ride. */
export function CallCard({ focus, status, onAnswer, onHangUp }: Props) {
  const { colors } = useTheme();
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
  const heading =
    status === 'incoming'
      ? 'Incoming call'
      : `On call • ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  const button = (
    id: string,
    label: string,
    icon: keyof typeof MaterialIcons.glyphMap,
    backgroundColor: string,
    color: string,
    onPress: () => void,
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={label}
      style={{ minWidth: 76, height: 60, alignItems: 'center', justifyContent: 'center', backgroundColor }}
    >
      <MaterialIcons name={icon} size={26} color={color} />
      <Text style={[type.labelSm, { color }]}>{label.toUpperCase()}</Text>
    </Focusable>
  );

  return (
    <View
      style={{
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerHigh,
        borderWidth: 1,
        borderColor: colors.success,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{heading}</Text>
        <Text style={[type.titleMd, { color: colors.onSurface }]} numberOfLines={1}>{name}</Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{number}</Text>
      </View>
      {status === 'incoming' && button('call-answer', 'Answer', 'call', colors.success, colors.onSuccess, onAnswer)}
      {button('call-hangup', 'Hang up', 'call-end', colors.error, colors.onError, onHangUp)}
    </View>
  );
}
