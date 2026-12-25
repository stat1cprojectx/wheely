import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { Share, Text, View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { Focusable } from '../src/components/Focusable';
import { SettingsRow } from '../src/components/SettingsRow';
import { TogglePill } from '../src/components/TogglePill';
import { setUpBikeAgain } from '../src/input/BikeBridge';
import { useController } from '../src/input/ControllerProvider';
import { useFocusScope } from '../src/input/useFocusScope';
import { BIKE_STATE_TEXT } from '../src/input/bikeButtons';
import type { ButtonEvent } from '../src/input/types';
import { useAppStore } from '../src/store/appStore';
import { useLogStore } from '../src/store/logStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const ORDER = ['hid', 'sim', 'last-key', 'test-up', 'test-down', 'test-enter', 'test-back', 'bike-setup', 'bike-log', 'go-back'];

/** Hands the bike log to whichever app the rider picks; needs a touch. */
function shareLog() {
  const { lines } = useLogStore.getState();
  void Share.share({ message: lines.join('\n') || 'The bike log is empty.' });
}

export default function ControllerScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isExpoGo, dispatch } = useController();
  const hidEnabled = useAppStore((s) => s.hidEnabled);
  const setHidEnabled = useAppStore((s) => s.setHidEnabled);
  const showSimulator = useAppStore((s) => s.showSimulator);
  const setShowSimulator = useAppStore((s) => s.setShowSimulator);
  const storeLastKey = useAppStore((s) => s.lastKey);
  const bikeState = useAppStore((s) => s.bikeState);
  const bikeSteps = useAppStore((s) => s.bikeSteps);
  const logLines = useLogStore((s) => s.lines.length);

  const focus = useFocusScope({
    id: 'controller',
    priority: 0,
    order: ORDER,
    initial: 'hid',
    onEnter: (id) => {
      switch (id) {
        case 'hid': setHidEnabled(!hidEnabled); return;
        case 'sim': setShowSimulator(!showSimulator); return;
        case 'test-up': return;
        case 'test-down': return;
        case 'test-enter': return;
        case 'test-back': return;
        case 'bike-setup': setUpBikeAgain(); return;
        case 'bike-log': shareLog(); return;
        case 'go-back': router.back(); return;
      }
    },
    onBack: () => {
      router.back();
      return true;
    },
  });

  const testButton = (
    id: string,
    event: ButtonEvent,
    icon: keyof typeof MaterialIcons.glyphMap,
    label: string,
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={() => dispatch(event, 'simulator')}
      style={{
        flex: 1,
        minHeight: 72,
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.xs,
        backgroundColor: colors.surfaceContainerHigh,
        borderColor: colors.outlineVariant,
      }}
    >
      <MaterialIcons name={icon} size={26} color={colors.primary} />
      <Text style={[type.labelSm, { color: colors.onSurface }]}>{label}</Text>
    </Focusable>
  );

  return (
    <AppShell footer={<BackDock focus={focus} onBack={() => router.back()} />}>
      <View style={{ flex: 1, gap: spacing.sm }}>

        <View style={{ paddingHorizontal: spacing.xs, paddingVertical: spacing.xs }}>
          <Text style={[type.headlineLg, { color: colors.onSurface }]}>Controller</Text>
          <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>Bike buttons and Bluetooth remotes</Text>
        </View>

        <SettingsRow
          id="hid"
          focus={focus}
          icon="bluetooth-connected"
          iconColor={colors.onPrimary}
          iconBackground={colors.primary}
          title="Bike controls"
          subtitle={isExpoGo ? 'Needs a dev build' : !hidEnabled ? 'Controls off' : bikeState ? BIKE_STATE_TEXT[bikeState] : 'Listening for a remote'}
          right={<TogglePill on={hidEnabled} />}
          onPress={() => setHidEnabled(!hidEnabled)}
        />

        <SettingsRow
          id="sim"
          focus={focus}
          icon="touch-app"
          iconColor={colors.secondary}
          title="On-screen test pad"
          subtitle={showSimulator ? 'Test pad visible' : 'Hidden'}
          right={<TogglePill on={showSimulator} />}
          onPress={() => setShowSimulator(!showSimulator)}
        />

        <SettingsRow
          id="last-key"
          focus={focus}
          icon="keyboard"
          iconColor={colors.tertiary}
          title="Last key received"
          subtitle={isExpoGo ? 'Pair the remote, then use a dev build' : 'Press a button on the bike'}
          right={
            <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.outlineVariant, backgroundColor: colors.surfaceContainerHigh, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
              <Text style={[type.monoSml, { color: colors.primary }]}>{storeLastKey ?? '—'}</Text>
            </View>
          }
          onPress={() => undefined}
        />

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {testButton('test-up', 'up', 'arrow-upward', 'Up')}
          {testButton('test-down', 'down', 'arrow-downward', 'Down')}
          {testButton('test-enter', 'enter', 'check', 'Enter')}
          {testButton('test-back', 'back', 'arrow-back', 'Back')}
        </View>

        <Focusable
          id="bike-setup"
          focus={focus}
          onPress={setUpBikeAgain}
          accessibilityLabel="Bike setup. Run again"
          style={{ backgroundColor: colors.surfaceContainer, borderColor: colors.outlineVariant, padding: spacing.md, gap: spacing.xs }}
        >
          <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>BIKE SETUP • ENTER TO RUN AGAIN</Text>
          {bikeSteps.length === 0 ? (
            <Text style={[type.monoSml, { color: colors.onSurface }]}>Starts when the bike connects</Text>
          ) : (
            bikeSteps.slice(-3).map((step, index) => (
              <Text key={index} style={[type.monoSml, { color: colors.onSurface }]} numberOfLines={3}>{step}</Text>
            ))
          )}
          <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>Up 01  Down 02  Enter 04  Back 03</Text>
        </Focusable>

        <Focusable
          id="bike-log"
          focus={focus}
          onPress={shareLog}
          accessibilityLabel="Share the bike log"
          style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainer, borderColor: colors.outlineVariant }}
        >
          <Text style={[type.labelLg, { color: colors.onSurface }]}>Share bike log ({logLines} lines)</Text>
        </Focusable>
      </View>
    </AppShell>
  );
}
