import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { SettingsRow } from '../src/components/SettingsRow';
import { TogglePill } from '../src/components/TogglePill';
import { buildLabel } from '../src/config/buildInfo';
import { BIKE_STATE_TEXT } from '../src/input/bikeButtons';
import { useFocusScope } from '../src/input/useFocusScope';
import { openMusicPicker, openSongAccessSettings, useMediaStore } from '../src/services/media';
import { useAppStore } from '../src/store/appStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const ORDER = ['theme', 'units', 'reroute', 'music', 'song-names', 'song-help', 'sounds', 'controller', 'album-theme', 'go-back'];
/** Rows keep this height and the list scrolls. */
const ROW_HEIGHT = 92;

export default function SettingsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const {
    theme, setTheme, toggleTheme,
    units, toggleUnits,
    hidEnabled,
    autoReroute, toggleAutoReroute,
  } = useAppStore();
  const bikeState = useAppStore((s) => s.bikeState);
  const musicApp = useAppStore((s) => s.musicApp);
  const buttonSounds = useAppStore((s) => s.buttonSounds);
  const toggleButtonSounds = useAppStore((s) => s.toggleButtonSounds);
  const albumTheme = useAppStore((s) => s.albumTheme);
  const toggleAlbumTheme = useAppStore((s) => s.toggleAlbumTheme);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowTops = useRef(new Map<string, number>());
  const songAccess = useMediaStore((s) => s.songAccess);
  // Shown until song names work: sideloaded installs can have the switch locked.
  const needsSongHelp = songAccess === false;

  const focus = useFocusScope({
    id: 'settings',
    priority: 0,
    order: needsSongHelp ? ORDER : ORDER.filter((id) => id !== 'song-help'),
    initial: 'theme',
    onEnter: (id) => {
      switch (id) {
        case 'theme': toggleTheme(); return;
        case 'units': toggleUnits(); return;
        case 'reroute': toggleAutoReroute(); return;
        case 'music': openMusicPicker('settings'); return;
        case 'song-names': openSongAccessSettings(); return;
        case 'song-help': void Linking.openSettings(); return;
        case 'sounds': toggleButtonSounds(); return;
        case 'controller': router.push('/controller'); return;
        case 'album-theme': toggleAlbumTheme(); return;
        case 'go-back': router.back(); return;
      }
    },
    onBack: () => {
      router.back();
      return true;
    },
  });

  // Keep the highlighted row on screen while moving with the bike buttons.
  useEffect(() => {
    const top = focus.focusedId ? rowTops.current.get(focus.focusedId) : undefined;
    if (top != null) scrollRef.current?.scrollTo({ y: Math.max(0, top - ROW_HEIGHT) });
  }, [focus.focusedId]);

  const slot = (id: string, row: ReactNode) => (
    <View style={{ height: ROW_HEIGHT }} onLayout={(event) => rowTops.current.set(id, event.nativeEvent.layout.y)}>
      {row}
    </View>
  );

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

        <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: spacing.xs, gap: spacing.sm }}>
        {slot('theme',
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
          />,
        )}
        {slot('units',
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
          />,
        )}
        {slot('reroute',
          <SettingsRow
            id="reroute"
            focus={focus}
            icon="alt-route"
            iconColor={colors.success}
            title="Auto reroute"
            subtitle={autoReroute ? 'Takes the new route at once' : 'Asks before changing route'}
            right={<TogglePill on={autoReroute} />}
            onPress={toggleAutoReroute}
          />,
        )}
        {slot('music',
          <SettingsRow
            id="music"
            focus={focus}
            icon="library-music"
            iconColor={colors.tertiary}
            title="Music app"
            subtitle={musicApp?.label ?? 'Asked on first Play'}
            right={<MaterialIcons name="chevron-right" size={38} color={colors.onSurfaceVariant} />}
            onPress={() => openMusicPicker('settings')}
          />,
        )}
        {slot('song-names',
          <SettingsRow
            id="song-names"
            focus={focus}
            icon="lyrics"
            iconColor={colors.success}
            title="Song names"
            subtitle={
              songAccess === null
                ? 'Not available in this build'
                : songAccess
                  ? 'Showing song and artist'
                  : 'Allow notification access'
            }
            right={<TogglePill on={!!songAccess} />}
            onPress={openSongAccessSettings}
          />,
        )}
        {needsSongHelp && slot('song-help',
          <SettingsRow
            id="song-help"
            focus={focus}
            icon="help-outline"
            iconColor={colors.onSurfaceVariant}
            title="Option greyed out?"
            subtitle="⋮ → Allow restricted settings"
            right={<MaterialIcons name="chevron-right" size={38} color={colors.onSurfaceVariant} />}
            onPress={() => void Linking.openSettings()}
          />,
        )}
        {slot('sounds',
          <SettingsRow
            id="sounds"
            focus={focus}
            icon="volume-up"
            iconColor={colors.secondary}
            title="Button sounds"
            subtitle={buttonSounds ? 'Bike buttons click' : 'Bike buttons are silent'}
            right={<TogglePill on={buttonSounds} />}
            onPress={toggleButtonSounds}
          />,
        )}
        {slot('controller',
          <SettingsRow
            id="controller"
            focus={focus}
            icon="bluetooth-connected"
            iconColor={colors.onSurfaceVariant}
            title="Controller"
            subtitle={!hidEnabled ? 'Controls off' : bikeState ? BIKE_STATE_TEXT[bikeState] : 'Bike buttons and remotes'}
            right={<MaterialIcons name="chevron-right" size={38} color={colors.onSurfaceVariant} />}
            onPress={() => router.push('/controller')}
          />,
        )}
        <Text style={[type.labelSm, { color: colors.onSurfaceVariant, paddingTop: spacing.sm }]}>EXPERIMENTAL • MAY REDUCE VISIBILITY</Text>
        {slot('album-theme',
          <SettingsRow
            id="album-theme"
            focus={focus}
            icon="palette"
            iconColor={colors.primary}
            title="Album art theme"
            subtitle={songAccess === false ? 'Needs Song names on' : 'App colours follow the song'}
            right={<TogglePill on={albumTheme} />}
            onPress={toggleAlbumTheme}
          />,
        )}
        </ScrollView>
      </View>
    </AppShell>
  );
}
