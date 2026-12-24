import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusScope } from '../input/useFocusScope';
import { chooseMusicApp, closeMusicPicker, mediaModule, useMediaStore, type MusicApp } from '../services/media';
import { isCallLive, releaseRinging, useCallStore } from '../store/callStore';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

const ROW_HEIGHT = 72;
const CANCEL = 'music-cancel';

function Picker() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [apps, setApps] = useState<MusicApp[] | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowId = (app: MusicApp) => `music-${app.id}`;

  const scope = useFocusScope({
    id: 'music-picker',
    priority: 20,
    order: [...(apps ?? []).map(rowId), CANCEL],
    initial: CANCEL,
    onEnter: (id) => {
      if (id === CANCEL) return void closeMusicPicker();
      const app = apps?.find((other) => rowId(other) === id);
      if (app) chooseMusicApp(app);
    },
    onBack: () => {
      closeMusicPicker();
      return true;
    },
  });

  useEffect(() => {
    let cancelled = false;
    (mediaModule()?.musicApps() ?? Promise.resolve([]))
      .catch(() => [])
      .then((found) => {
        if (cancelled) return;
        setApps(found);
        if (found[0]) scope.focus(rowId(found[0]));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const index = apps?.findIndex((app) => rowId(app) === scope.focusedId) ?? -1;
    if (index >= 0) scrollRef.current?.scrollTo({ y: Math.max(0, (index - 2) * ROW_HEIGHT) });
  }, [apps, scope.focusedId]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      releaseRinging();
      return closeMusicPicker();
    });
    return () => sub.remove();
  }, []);

  const row = (id: string, label: string, onPress: () => void) => (
    // The padding leaves room for the focus ring inside the fixed row.
    <View key={id} style={{ height: ROW_HEIGHT, padding: spacing.xs }}>
      <Focusable
        id={id}
        focus={scope}
        onPress={onPress}
        style={{
          flex: 1,
          justifyContent: 'center',
          paddingHorizontal: spacing.md,
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.outlineVariant,
        }}
      >
        <Text style={[type.titleMd, { color: colors.onSurface }]} numberOfLines={1}>{label}</Text>
      </Focusable>
    </View>
  );

  return (
    <View
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 200,
        elevation: 30,
        backgroundColor: colors.background,
        paddingTop: insets.top + spacing.page,
        paddingBottom: insets.bottom + spacing.page,
        paddingHorizontal: spacing.page,
        gap: spacing.sm,
      }}
    >
      <View>
        <Text style={[type.titleLg, { color: colors.onSurface }]}>Music app</Text>
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
          Play starts this one. Change it in Settings.
        </Text>
      </View>
      {!apps && <ActivityIndicator size="large" color={colors.primary} />}
      {apps?.length === 0 && (
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>No music apps found.</Text>
      )}
      <ScrollView ref={scrollRef} style={{ flex: 1, borderRadius: radius.lg }} showsVerticalScrollIndicator={false}>
        {apps?.map((app) => row(rowId(app), app.label, () => chooseMusicApp(app)))}
      </ScrollView>
      {row(CANCEL, 'Cancel', () => void closeMusicPicker())}
    </View>
  );
}

/** The preferred music app list, over whichever screen asked for it. */
export function MusicAppPicker() {
  const open = useMediaStore((s) => s.picker !== null);
  const onCall = useCallStore((s) => isCallLive(s.status));

  // A call needs its own card and buttons.
  useEffect(() => {
    if (onCall) closeMusicPicker();
  }, [onCall]);

  return open && !onCall ? <Picker /> : null;
}
