import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusScope } from '../input/useFocusScope';
import { useAppStore, type SavedPlace } from '../store/appStore';
import { searchPlaces, type PlaceResult } from '../services/routing';
import { getCurrentLocation, type LatLng } from '../services/location';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

type Props = {
  onClose: () => void;
  onPick: (place: PlaceResult) => void;
  saveAs?: 'home' | 'work' | null;
  initialQuery?: string;
  /** Opens keyboard/focus immediately when launched from a primary search action. */
  autoFocus?: boolean;
};

export function DestinationOverlay({
  onClose,
  onPick,
  saveAs = null,
  initialQuery = '',
  autoFocus = false,
}: Props) {
  const { colors } = useTheme();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [near, setNear] = useState<LatLng | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [hasFocus, setHasFocus] = useState(autoFocus);
  const setTextEditing = useAppStore((s) => s.setTextEditing);
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);

  useEffect(() => {
    getCurrentLocation().then(setNear).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const found = await searchPlaces(trimmed, near ?? undefined);
        if (!cancelled) setResults(found);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Search failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [near, query]);

  const savedItems = useMemo(() => {
    const items: Array<{ id: string; label: string; place: SavedPlace | null; icon: keyof typeof MaterialIcons.glyphMap; color: string }> = [
      { id: 'dest-home', label: 'Home', place: homePlace, icon: 'home', color: colors.secondary },
      { id: 'dest-work', label: 'Work', place: workPlace, icon: 'work', color: colors.primary },
    ];
    return items;
  }, [colors.primary, colors.secondary, homePlace, workPlace]);

  // Show saved shortcuts only when not actively typing a search.
  const showSaved = query.trim().length === 0;
  const order = ['dest-search', ...(showSaved ? savedItems.map((i) => i.id) : []), ...results.map((r) => `res-${r.id}`), 'dest-close'];

  const submitSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      const found = results.length > 0 ? results : await searchPlaces(trimmed, near ?? undefined);
      if (found.length > 0) onPick(found[0]);
      else setError('No places found.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed');
    } finally {
      setSubmitting(false);
    }
  };

  const scope = useFocusScope({
    id: 'destination-overlay',
    priority: 10,
    order,
    initial: 'dest-search',
    onEnter: (id) => {
      if (id === 'dest-search') {
        if (query.trim()) void submitSearch();
        else inputRef.current?.focus();
        return;
      }
      if (id === 'dest-close') {
        inputRef.current?.blur();
        setTextEditing(false);
        onClose();
        return;
      }
      const saved = savedItems.find((item) => item.id === id);
      if (saved) {
        if (saved.place) {
          onPick({
            id: saved.place.id,
            name: saved.place.name,
            subtitle: saved.place.subtitle ?? saved.label,
            coordinate: { latitude: saved.place.latitude, longitude: saved.place.longitude },
          });
        } else {
          setQuery(saveAs === saved.label.toLowerCase() ? '' : saved.label);
          inputRef.current?.focus();
        }
        return;
      }
      const result = results.find((r) => `res-${r.id}` === id);
      if (result) onPick(result);
    },
    onBack: () => {
      inputRef.current?.blur();
      setTextEditing(false);
      onClose();
      return true;
    },
    onFocusChange: (id) => {
      if (id !== 'dest-search') {
        inputRef.current?.blur();
        setTextEditing(false);
      }
    },
  });

  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 30,
        backgroundColor: colors.surface,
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
              minHeight: 52,
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              backgroundColor: colors.surfaceContainer,
              borderColor: colors.outlineVariant,
              borderRadius: radius.full,
            }}
          >
            <MaterialIcons name="search" size={22} color={colors.success} />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
              autoFocus={autoFocus}
              showSoftInputOnFocus
              onSubmitEditing={() => void submitSearch()}
              placeholder={saveAs ? `Search to save ${saveAs}` : 'Search destination'}
              placeholderTextColor={colors.onSurfaceVariant}
              onFocus={() => {
                setHasFocus(true);
                setTextEditing(true);
              }}
              onBlur={() => {
                setHasFocus(false);
                setTextEditing(false);
              }}
              style={[type.bodyMd, { flex: 1, color: colors.onSurface, padding: 0 }]}
            />
            {(loading || submitting) && <ActivityIndicator size="small" color={colors.primary} />}
          </Focusable>
          <Focusable
            id="dest-close"
            focus={scope}
            onPress={() => {
              inputRef.current?.blur();
              setTextEditing(false);
              onClose();
            }}
            accessibilityLabel="Close destination search"
            radius={radius.full}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainer, borderColor: colors.outlineVariant }}
          >
            <MaterialIcons name="close" size={22} color={colors.onSurfaceVariant} />
          </Focusable>
        </View>

        {hasFocus && query.trim().length === 0 && !saveAs && (
          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            Search places, addresses, or destinations.
          </Text>
        )}

        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
          showsVerticalScrollIndicator={false}
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={{ gap: spacing.xs, paddingBottom: spacing.xs }}
        >
          {showSaved && (
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {savedItems.map((item) => (
                <Focusable
                  key={item.id}
                  id={item.id}
                  focus={scope}
                  onPress={() => {
                    if (item.place) {
                      onPick({ id: item.place.id, name: item.place.name, subtitle: item.place.subtitle ?? item.label, coordinate: { latitude: item.place.latitude, longitude: item.place.longitude } });
                    } else {
                      setQuery('');
                      inputRef.current?.focus();
                    }
                  }}
                  style={{
                    flex: 1,
                    minHeight: 56,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.sm,
                    padding: spacing.sm,
                    backgroundColor: colors.surfaceContainer,
                    borderColor: colors.outlineVariant,
                  }}
                >
                  <MaterialIcons name={item.icon} size={22} color={item.color} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[type.labelLg, { color: colors.onSurface }]}>{item.label}</Text>
                    <Text style={[type.monoSml, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
                      {item.place?.name ?? (saveAs === item.label.toLowerCase() ? 'Search to save' : 'Not set')}
                    </Text>
                  </View>
                </Focusable>
              ))}
            </View>
          )}

          {!!error && <Text style={[type.bodySm, { color: colors.error }]}>{error}</Text>}

          {results.map((result) => (
            <Focusable
              key={result.id}
              id={`res-${result.id}`}
              focus={scope}
              onPress={() => onPick(result)}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.sm,
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.outlineVariant,
              }}
            >
              <MaterialIcons name="place" size={20} color={colors.onSurfaceVariant} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[type.labelLg, { color: colors.onSurface }]} numberOfLines={1}>{result.name}</Text>
                <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{result.subtitle}</Text>
              </View>
            </Focusable>
          ))}
        </ScrollView>
    </View>
  );
}
