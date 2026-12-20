import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRef, useState, type ComponentRef } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useFocusScope } from '../input/useFocusScope';
import { useAppStore } from '../store/appStore';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  onClose: () => void;
  onPick: (destination: string, subtitle: string) => void;
};

export function DestinationOverlay({ onClose, onPick }: Props) {
  const { colors } = useTheme();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState('');
  const setTextEditing = useAppStore((s) => s.setTextEditing);

  const scope = useFocusScope({
    id: 'destination-overlay',
    priority: 10,
    order: ['dest-search', 'dest-home', 'dest-work', 'dest-close'],
    initial: 'dest-search',
    onEnter: (id) => {
      if (id === 'dest-search') inputRef.current?.focus();
      if (id === 'dest-home') onPick('Home', '22 min • 8.4 mi');
      if (id === 'dest-work') onPick('Work', '18 min • 6.1 mi');
      if (id === 'dest-close') onClose();
    },
    onBack: () => {
      onClose();
      return true;
    },
  });

  const suggestion = (id: string, title: string, eta: string, icon: keyof typeof MaterialIcons.glyphMap, color: string) => (
    <Focusable
      id={id}
      focus={scope}
      onPress={() => onPick(title, eta)}
      style={{
        flex: 1,
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        padding: spacing.sm,
        backgroundColor: colors.surfaceContainer,
        borderColor: colors.outlineVariant,
      }}
    >
      <MaterialIcons name={icon} size={22} color={color} />
      <View>
        <Text style={[type.labelLg, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]}>{eta}</Text>
      </View>
    </Focusable>
  );

  return (
    <View
      style={{
        position: 'absolute',
        top: spacing.sm,
        left: spacing.sm,
        right: spacing.sm,
        zIndex: 20,
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceContainerHigh,
        borderWidth: 1,
        borderColor: colors.success,
        padding: spacing.md,
        gap: spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
        <Focusable
          id="dest-search"
          focus={scope}
          onPress={() => inputRef.current?.focus()}
          style={{
            flex: 1,
            minHeight: 40,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.outlineVariant,
            borderRadius: radius.full,
          }}
        >
          <MaterialIcons name="search" size={20} color={colors.success} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            returnKeyType="go"
            placeholder="Search destination"
            placeholderTextColor={colors.onSurfaceVariant}
            onFocus={() => setTextEditing(true)}
            onBlur={() => setTextEditing(false)}
            onSubmitEditing={() => {
              if (query.trim()) onPick(query.trim(), 'Route ready');
            }}
            style={[type.bodySm, { flex: 1, color: colors.onSurface, padding: 0 }]}
          />
        </Focusable>
        <Focusable
          id="dest-close"
          focus={scope}
          onPress={onClose}
          accessibilityLabel="Close destination search"
          radius={radius.full}
          style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainer, borderColor: colors.outlineVariant }}
        >
          <MaterialIcons name="close" size={20} color={colors.onSurfaceVariant} />
        </Focusable>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {suggestion('dest-home', 'Home', '22 min', 'home', colors.secondary)}
        {suggestion('dest-work', 'Work', '18 min', 'work', colors.primary)}
      </View>
    </View>
  );
}
