import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { SettingsRow } from '../src/components/SettingsRow';
import { TogglePill } from '../src/components/TogglePill';
import { buildLabel } from '../src/config/buildInfo';
import { BIKE_STATE_TEXT } from '../src/input/bikeButtons';
import { useFocusScope } from '../src/input/useFocusScope';
import { useAppStore } from '../src/store/appStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const ORDER = ['theme', 'helmet', 'voice', 'visor', 'units', 'reroute', 'controller', 'go-back'];

export default function SettingsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const {
    theme, setTheme, toggleTheme,
    volume, adjustVolume,
    voiceWake, toggleVoiceWake,
    visorContrast, toggleVisorContrast,
    units, toggleUnits,
    hidEnabled,
    autoReroute, toggleAutoReroute,
  } = useAppStore();
  const bikeState = useAppStore((s) => s.bikeState);
  const [volumeMode, setVolumeMode] = useState(false);

  const focus = useFocusScope({
    id: 'settings',
    priority: 0,
    order: ORDER,
    initial: 'theme',
    onMove: (direction, current) => {
      if (volumeMode && current === 'helmet') {
        adjustVolume(direction === 'up' ? 10 : -10);
        return true;
      }
      return false;
    },
    onFocusChange: (id) => {
      if (id !== 'helmet') setVolumeMode(false);
    },
    onEnter: (id) => {
      switch (id) {
        case 'theme': toggleTheme(); return;
        case 'helmet': setVolumeMode((v) => !v); return;
        case 'voice': toggleVoiceWake(); return;
        case 'visor': toggleVisorContrast(); return;
        case 'units': toggleUnits(); return;
        case 'reroute': toggleAutoReroute(); return;
        case 'controller': router.push('/controller'); return;
        case 'go-back': router.back(); return;
      }
    },
    onBack: () => {
      if (volumeMode) {
        setVolumeMode(false);
        return true;
      }
      router.back();
      return true;
    },
  });

  const themeControl = (
    <View style={{ flexDirection: 'row', borderRadius: radius.md, borderWidth: 1, borderColor: colors.outlineVariant, backgroundColor: colors.surfaceContainerHigh, padding: spacing.xs }}>
      {(['Dark', 'Light'] as const).map((mode) => (
        <Pressable
          key={mode}
          onPress={() => setTheme(mode.toLowerCase() as 'dark' | 'light')}
          style={{
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.sm,
            borderRadius: radius.sm,
            backgroundColor: theme === mode.toLowerCase() ? colors.primary : 'transparent',
          }}
        >
          <Text style={[type.labelSm, { color: theme === mode.toLowerCase() ? colors.onPrimary : colors.onSurfaceVariant }]}>{mode}</Text>
        </Pressable>
      ))}
    </View>
  );

  const volumeControl = (
    <View style={{ flexDirection: 'row', gap: spacing.xs }}>
      <Pressable
        accessibilityLabel="Decrease helmet volume"
        onPress={() => adjustVolume(-10)}
        style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.surfaceContainerHigh, borderWidth: 1, borderColor: colors.outlineVariant, alignItems: 'center', justifyContent: 'center' }}
      >
        <MaterialIcons name="remove" size={24} color={colors.onSurface} />
      </Pressable>
      <Pressable
        accessibilityLabel="Increase helmet volume"
        onPress={() => adjustVolume(10)}
        style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.surfaceContainerHigh, borderWidth: 1, borderColor: colors.outlineVariant, alignItems: 'center', justifyContent: 'center' }}
      >
        <MaterialIcons name="add" size={24} color={colors.onSurface} />
      </Pressable>
    </View>
  );

  return (
    <AppShell footer={<BackDock focus={focus} onBack={() => router.back()} />}>
      <View style={{ flex: 1, gap: spacing.sm }}>

        <View style={{ paddingHorizontal: spacing.xs, paddingVertical: spacing.xs, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text style={[type.headlineLg, { color: colors.onSurface }]}>Settings</Text>
            <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>Display, audio, connections</Text>
          </View>
          <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.outlineVariant, backgroundColor: colors.surfaceContainerHigh, paddingHorizontal: spacing.md, paddingVertical: spacing.xs }}>
            <Text style={[type.monoSml, { color: colors.primary }]}>{buildLabel()}</Text>
          </View>
        </View>

        <SettingsRow
          id="theme"
          focus={focus}
          icon="dark-mode"
          iconColor={colors.onPrimary}
          iconBackground={colors.primary}
          title="Theme"
          subtitle={theme === 'dark' ? 'Dark mode' : 'Light mode'}
          right={themeControl}
          onPress={toggleTheme}
        />

        <SettingsRow
          id="helmet"
          focus={focus}
          icon="headset-mic"
          iconColor={colors.success}
          title="Helmet Audio"
          subtitle={
            <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
              Intercom • <Text style={{ fontFamily: type.monoMd.fontFamily, fontWeight: '600' as const }}>{volume}%</Text>
            </Text>
          }
          focusHint={volumeMode ? '↑ / ↓ volume • Back when done' : 'Enter to adjust with the bike buttons'}
          right={volumeControl}
          onPress={() => setVolumeMode((v) => !v)}
        />

        <SettingsRow
          id="voice"
          focus={focus}
          icon="record-voice-over"
          iconColor={colors.tertiary}
          title="Voice Wake Word"
          subtitle={voiceWake ? 'Hands-free wake word on' : 'Hands-free wake word off'}
          right={<TogglePill on={voiceWake} />}
          onPress={toggleVoiceWake}
        />

        <SettingsRow
          id="visor"
          focus={focus}
          icon="contrast"
          iconColor={colors.secondary}
          title="Visor Contrast"
          subtitle={visorContrast ? 'Bold visor contrast on' : 'Standard contrast'}
          right={<TogglePill on={visorContrast} />}
          onPress={toggleVisorContrast}
        />

        <SettingsRow
          id="units"
          focus={focus}
          icon="speed"
          iconColor={colors.primary}
          title="Units"
          subtitle={units === 'US' ? 'MPH • Miles • °F' : 'KM/H • km • °C'}
          right={
            <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.outlineVariant, backgroundColor: colors.surfaceContainerHigh, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
              <Text style={[type.monoSml, { color: colors.primary }]}>{units === 'US' ? 'US' : 'METRIC'}</Text>
            </View>
          }
          onPress={toggleUnits}
        />

        <SettingsRow
          id="reroute"
          focus={focus}
          icon="alt-route"
          iconColor={colors.success}
          title="Auto reroute"
          subtitle={autoReroute ? 'Takes the new route at once' : 'Asks before changing route'}
          right={<TogglePill on={autoReroute} />}
          onPress={toggleAutoReroute}
        />

        <SettingsRow
          id="controller"
          focus={focus}
          icon="bluetooth-connected"
          iconColor={colors.onSurfaceVariant}
          title="Controller"
          subtitle={!hidEnabled ? 'Controls off' : bikeState ? BIKE_STATE_TEXT[bikeState] : 'Bike buttons and remotes'}
          right={<MaterialIcons name="chevron-right" size={38} color={colors.onSurfaceVariant} />}
          onPress={() => router.push('/controller')}
        />
      </View>
    </AppShell>
  );
}
