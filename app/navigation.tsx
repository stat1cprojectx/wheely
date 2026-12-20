import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { AiOverlay } from '../src/components/AiOverlay';
import { AppShell } from '../src/components/AppShell';
import { AppsView } from '../src/components/AppsView';
import { Dock } from '../src/components/Dock';
import { Focusable } from '../src/components/Focusable';
import { MapSurface } from '../src/components/MapSurface';
import { MediaCard } from '../src/components/MediaCard';
import { useFocusScope } from '../src/input/useFocusScope';
import { useAppStore } from '../src/store/appStore';
import { radius, spacing, type, useTheme } from '../src/theme/tokens';

const BASE_ORDER = ['recenter', 'voice', 'stop', 'prev', 'play', 'next', 'ask-ai', 'more'];
const APPS_ORDER = [
  'recenter', 'voice', 'stop',
  'apps-home', 'apps-alex', 'apps-coffee', 'apps-podcasts', 'apps-settings',
  'ask-ai', 'more',
];

export default function NavigationScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ destination?: string }>();
  const { colors } = useTheme();
  const units = useAppStore((s) => s.units);
  const setDestination = useAppStore((s) => s.setDestination);
  const clearDestination = useAppStore((s) => s.clearDestination);
  const [appsOpen, setAppsOpen] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);

  const destination = params.destination ?? 'Home';
  const eta = units === 'US' ? '19 min' : '19 min';
  const distance = units === 'US' ? '8.4 mi' : '13.5 km';
  const arrival = '6:12';
  const speed = units === 'US' ? '48' : '77';
  const speedUnit = units === 'US' ? 'MPH' : 'KM/H';

  const stopNavigation = () => {
    clearDestination();
    router.back();
  };

  const focus = useFocusScope({
    id: 'navigation',
    priority: 0,
    order: appsOpen ? APPS_ORDER : BASE_ORDER,
    initial: 'recenter',
    onEnter: (id) => {
      switch (id) {
        case 'recenter': return;
        case 'voice': setVoiceOn((v) => !v); return;
        case 'stop': stopNavigation(); return;
        case 'prev': return;
        case 'play': setPlaying((v) => !v); return;
        case 'next': return;
        case 'ask-ai': setShowAi((v) => !v); return;
        case 'more': setAppsOpen((v) => !v); return;
        case 'apps-home': setDestination('Home', '22 min • 8.4 mi'); return;
        case 'apps-alex': setShowAi(true); return;
        case 'apps-coffee': setDestination('Coffee', '6 min • 1.2 mi'); return;
        case 'apps-podcasts': setPlaying((v) => !v); return;
        case 'apps-settings': router.push('/settings'); return;
      }
    },
    onBack: () => {
      if (appsOpen) {
        setAppsOpen(false);
        return true;
      }
      stopNavigation();
      return true;
    },
  });

  const roundControl = (
    id: string,
    icon: keyof typeof MaterialIcons.glyphMap,
    color: string,
    onPress: () => void,
    label: string,
  ) => (
    <Focusable
      id={id}
      focus={focus}
      onPress={onPress}
      accessibilityLabel={label}
      radius={radius.full}
      style={{
        width: 40,
        height: 40,
        borderRadius: radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceContainerLow,
        borderColor: colors.outlineVariant,
      }}
    >
      <MaterialIcons name={icon} size={20} color={color} />
    </Focusable>
  );

  return (
    <AppShell
      footer={<Dock focus={focus} onAskAi={() => setShowAi((v) => !v)} onMore={() => setAppsOpen((v) => !v)} moreActive={appsOpen} />}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'column', gap: spacing.sm }}>

        <View
          style={{
            flex: 1,
            minHeight: 280,
            borderRadius: radius.xl,
            overflow: 'hidden',
            backgroundColor: colors.surfaceContainerLowest,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
          }}
        >
          <MapSurface active />

          <View style={{ position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, zIndex: 10 }}>
            <View
              style={{
                borderRadius: radius.lg,
                backgroundColor: colors.surfaceContainerLow,
                borderWidth: 1,
                borderColor: colors.outlineVariant,
                padding: spacing.sm,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: radius.md,
                  backgroundColor: colors.primaryContainer,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <MaterialIcons name="merge" size={24} color={colors.onPrimaryContainer} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
                  <Text style={[type.headlineMd, { color: colors.onSurface }]}>0.6 mi</Text>
                  <Text style={[type.monoSml, { color: colors.primary }]}>I-80 E</Text>
                </View>
                <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
                  Merge onto I-80 E toward {destination}
                </Text>
              </View>
            </View>
          </View>

          <View style={{ position: 'absolute', right: spacing.sm, bottom: 64, zIndex: 10, gap: spacing.xs }}>
            {roundControl('recenter', 'my-location', colors.primary, () => undefined, 'Recenter navigation')}
            {roundControl('voice', voiceOn ? 'volume-up' : 'volume-off', voiceOn ? colors.onSurface : colors.outline, () => setVoiceOn((v) => !v), 'Voice guidance')}
          </View>

          <View
            style={{
              position: 'absolute',
              left: spacing.sm,
              right: spacing.sm,
              bottom: spacing.sm,
              zIndex: 10,
              borderRadius: radius.full,
              backgroundColor: colors.surfaceContainerLow,
              borderWidth: 1,
              borderColor: colors.outlineVariant,
              paddingLeft: spacing.xs,
              paddingRight: spacing.md,
              paddingVertical: spacing.xs,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.sm,
            }}
          >
            <Focusable
              id="stop"
              focus={focus}
              onPress={stopNavigation}
              radius={radius.full}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
                borderRadius: radius.full,
                backgroundColor: colors.errorContainer,
                borderColor: colors.errorContainer,
              }}
            >
              <MaterialIcons name="close" size={18} color={colors.onErrorContainer} />
              <Text style={[type.labelSm, { color: colors.onErrorContainer }]}>Stop</Text>
            </Focusable>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minWidth: 0 }}>
              <Text style={[type.monoSml, { color: colors.secondary }]}>{eta}</Text>
              <Text style={{ color: colors.outline }}>•</Text>
              <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>{distance}</Text>
              <Text style={{ color: colors.outline }}>•</Text>
              <Text style={[type.monoSml, { color: colors.onSurface }]}>{arrival}</Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, paddingLeft: spacing.sm, borderLeftWidth: 1, borderLeftColor: colors.outlineVariant }}>
              <Text style={[type.monoMd, { color: colors.onSurface }]}>{speed}</Text>
              <Text style={[type.labelSm, { color: colors.outline }]}>{speedUnit}</Text>
            </View>
          </View>

          {showAi && (
            <AiOverlay
              onClose={() => setShowAi(false)}
              prompt="Ask for coffee, traffic, or messages"
            />
          )}
        </View>

        <View style={{ flexShrink: 0 }}>
          {appsOpen ? (
            <AppsView
              focus={focus}
              onHome={() => setDestination('Home', '22 min • 8.4 mi')}
              onAlex={() => setShowAi(true)}
              onCoffee={() => setDestination('Coffee', '6 min • 1.2 mi')}
              onPodcasts={() => setPlaying((v) => !v)}
              onSettings={() => router.push('/settings')}
            />
          ) : (
            <MediaCard
              focus={focus}
              variant="full"
              playing={playing}
              onTogglePlay={() => setPlaying((v) => !v)}
            />
          )}
        </View>
      </View>
    </AppShell>
  );
}
