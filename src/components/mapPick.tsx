import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { FocusApi } from '../input/useFocusScope';
import type { LatLng } from '../services/location';
import { distanceMeters, identifyMapPlace, isAbortError } from '../services/routing';
import { PIN_LABEL, savedLabel, type SaveTarget } from '../services/savedPlaces';
import { controlHeight, radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

export function mapPickOrder(pendingPin: LatLng | null) {
  return pendingPin
    ? ['pick-confirm', 'pick-again', 'pick-cancel', 'pick-recenter', 'pick-north']
    : ['pick-cancel', 'pick-recenter', 'pick-north'];
}

type Options = {
  /** Map taps are ignored while this is false. */
  active: boolean;
  /** A named place was tapped; no confirmation needed. */
  onPlace: (coordinate: LatLng, name: string, subtitle: string) => void;
  /** A pin was dropped and is waiting for confirmation. */
  onPin: () => void;
};

/** Tap and long-press handling shared by every "pick on map" surface. */
export function useMapPick({ active, onPlace, onPin }: Options) {
  const [pendingPin, setPendingPin] = useState<LatLng | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const lastLongPressAtRef = useRef(0);
  const tapAbortRef = useRef<AbortController | null>(null);
  const lastTapRef = useRef<{ at: number; coordinate: LatLng; named: boolean } | null>(null);

  useEffect(() => () => tapAbortRef.current?.abort(), []);

  const clearPin = useCallback(() => setPendingPin(null), []);

  const reset = useCallback(() => {
    tapAbortRef.current?.abort();
    lastTapRef.current = null;
    setPendingPin(null);
  }, []);

  const dropPin = (coordinate: LatLng) => {
    setPendingPin(coordinate);
    onPin();
  };

  // Short tap: native POI or reverse-geocoded named place is chosen right away;
  // unnamed points still require the pin confirmation.
  const handleTap = async (coordinate: LatLng, poiName?: string) => {
    if (!activeRef.current || Date.now() - lastLongPressAtRef.current < 700) return;
    const now = Date.now();
    const previous = lastTapRef.current;
    if (previous && now - previous.at < 400 && distanceMeters(previous.coordinate, coordinate) < 20) {
      if (previous.named || !poiName) return;
      tapAbortRef.current?.abort();
    }
    lastTapRef.current = { at: now, coordinate, named: !!poiName };
    if (poiName) {
      onPlace(coordinate, poiName, PIN_LABEL);
      return;
    }
    tapAbortRef.current?.abort();
    const controller = new AbortController();
    tapAbortRef.current = controller;
    try {
      const identified = await identifyMapPlace(coordinate, controller.signal);
      if (controller.signal.aborted || !activeRef.current) return;
      if (identified) onPlace(coordinate, identified.name, identified.subtitle);
      else dropPin(coordinate);
    } catch (error) {
      if (isAbortError(error) || !activeRef.current) return;
      dropPin(coordinate);
    }
  };

  const handleLongPress = (coordinate: LatLng) => {
    lastLongPressAtRef.current = Date.now();
    tapAbortRef.current?.abort();
    lastTapRef.current = null;
    dropPin(coordinate);
  };

  return { pendingPin, clearPin, reset, handleTap, handleLongPress };
}

type ControlsProps = {
  focus: FocusApi;
  pendingPin: LatLng | null;
  northLocked: boolean;
  /** Set when the point will be saved rather than ridden to. */
  saveAs?: SaveTarget | null;
  error?: string | null;
  onConfirm: () => void;
  onPickAgain: () => void;
  onCancel: () => void;
  onRecenter: () => void;
  onLockNorth: () => void;
};

/** Instruction card and buttons drawn over the map while picking a point. */
export function MapPickControls({
  focus,
  pendingPin,
  northLocked,
  saveAs = null,
  error,
  onConfirm,
  onPickAgain,
  onCancel,
  onRecenter,
  onLockNorth,
}: ControlsProps) {
  const { colors } = useTheme();
  const label = saveAs ? savedLabel(saveAs) : null;
  const title = pendingPin
    ? `${saveAs === 'place' ? 'Place' : (label ?? 'Destination')} pin selected`
    : label
      ? `Set ${label} on map`
      : 'Select destination on map';
  const confirmText =
    saveAs === 'place' ? 'SAVE PLACE' : label ? `SAVE AS ${label.toUpperCase()}` : 'USE THIS DESTINATION';

  const roundButton = {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
  const textButton = {
    flex: 1,
    height: controlHeight,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceContainerLow,
    borderColor: colors.outlineVariant,
  };

  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 20,
        justifyContent: 'space-between',
        paddingTop: spacing.sm,
        pointerEvents: 'box-none',
      }}
    >
      <View
        style={{
          backgroundColor: colors.surfaceContainerLow,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          padding: spacing.sm,
        }}
      >
        <Text style={[type.labelLg, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          {pendingPin
            ? `${pendingPin.latitude.toFixed(5)}, ${pendingPin.longitude.toFixed(5)} — confirm or long press again`
            : 'Tap a named place, or long press anywhere to drop a pin'}
        </Text>
      </View>

      <View style={{ gap: spacing.xs }}>
        {!!error && <Text style={[type.bodySm, { color: colors.error }]}>{error}</Text>}
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          {pendingPin && (
            <Focusable
              id="pick-confirm"
              focus={focus}
              onPress={onConfirm}
              accessibilityLabel={confirmText}
              radius={radius.md}
              style={[textButton, { flex: 2, backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}
            >
              <Text style={[type.labelLg, { color: colors.onPrimaryContainer }]}>{confirmText}</Text>
            </Focusable>
          )}
          {pendingPin && (
            <Focusable
              id="pick-again"
              focus={focus}
              onPress={onPickAgain}
              accessibilityLabel="Pick another point"
              radius={radius.md}
              style={textButton}
            >
              <Text style={[type.labelSm, { color: colors.onSurface }]}>PICK AGAIN</Text>
            </Focusable>
          )}
          <Focusable
            id="pick-cancel"
            focus={focus}
            onPress={onCancel}
            accessibilityLabel="Cancel map selection"
            radius={radius.md}
            style={textButton}
          >
            <Text style={[type.labelSm, { color: colors.onSurface }]}>CANCEL</Text>
          </Focusable>
        </View>
      </View>

      <View style={{ position: 'absolute', right: 0, bottom: 124, zIndex: 21 }}>
        <Focusable
          id="pick-north"
          focus={focus}
          onPress={onLockNorth}
          accessibilityLabel="Lock map to north"
          radius={radius.full}
          style={[
            roundButton,
            {
              backgroundColor: northLocked ? colors.primary : colors.surfaceContainerLow,
              borderColor: northLocked ? colors.primary : colors.outlineVariant,
            },
          ]}
        >
          <MaterialIcons name="explore" size={22} color={northLocked ? colors.onPrimary : colors.primary} />
        </Focusable>
      </View>

      <View style={{ position: 'absolute', right: 0, bottom: 72, zIndex: 21 }}>
        <Focusable
          id="pick-recenter"
          focus={focus}
          onPress={onRecenter}
          accessibilityLabel="Recenter map"
          radius={radius.full}
          style={[roundButton, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.outlineVariant }]}
        >
          <MaterialIcons name="my-location" size={22} color={colors.primary} />
        </Focusable>
      </View>
    </View>
  );
}
