import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusScope } from '../input/useFocusScope';
import { SLIDE_MS } from '../navigation/transitions';
import { useAppStore, type SavedPlace } from '../store/appStore';
import { isAbortError, searchPlaces, type PlaceResult } from '../services/routing';
import { getCurrentLocation, type LatLng } from '../services/location';
import { placeTitle, savedLabel, sortPlaces, type SaveTarget } from '../services/savedPlaces';
import { useVoiceSearch } from '../services/voiceSearch';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';
import { ShortcutCard } from './QuickActions';

const SEARCH_DEBOUNCE_MS = 600;
const MIN_SEARCH_CHARS = 3;
const CARD_HEIGHT = 88;

type Props = {
  onClose: () => void;
  onPick: (place: PlaceResult) => void;
  saveAs?: SaveTarget | null;
  /** An unset Home or Work was chosen: the next place picked should be saved as it. */
  onSetSaved?: (kind: 'home' | 'work') => void;
  initialQuery?: string;
  /** 'origin' turns this into a "where from?" search. */
  mode?: 'destination' | 'origin';
  onPickCurrentLocation?: () => void;
  /** Opens the interactive centered map to long-press a destination pin. */
  onPickOnMap?: () => void;
  /** Opens keyboard/focus immediately when launched from a primary search action. */
  autoFocus?: boolean;
};

export function DestinationOverlay({
  onClose,
  onPick,
  saveAs = null,
  onSetSaved,
  initialQuery = '',
  mode = 'destination',
  onPickCurrentLocation,
  onPickOnMap,
  autoFocus = false,
}: Props) {
  const { colors } = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowTops = useRef(new Map<string, number>());
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [near, setNear] = useState<LatLng | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<PlaceResult[]> } | null>(null);
  const resultsKeyRef = useRef<string | null>(null);
  const setTextEditing = useAppStore((s) => s.setTextEditing);
  const homePlace = useAppStore((s) => s.homePlace);
  const workPlace = useAppStore((s) => s.workPlace);
  const savedPlaces = useAppStore((s) => s.savedPlaces);
  const places = useMemo(() => sortPlaces(savedPlaces), [savedPlaces]);

  useEffect(() => {
    getCurrentLocation().then(setNear).catch(() => undefined);
    return () => {
      controllerRef.current?.abort();
      setTextEditing(false);
    };
  }, [setTextEditing]);

  const searchKey = useCallback(
    (text: string, coord?: LatLng) =>
      `${text.trim().toLowerCase()}|${coord ? `${coord.latitude.toFixed(2)},${coord.longitude.toFixed(2)}` : ''}`,
    [],
  );

  // One in-flight request per query/location; abort stale work when the query changes.
  const runSearch = useCallback(
    (trimmed: string, coord?: LatLng) => {
      const key = searchKey(trimmed, coord);
      if (inFlightRef.current?.key === key) return inFlightRef.current.promise;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const promise = searchPlaces(trimmed, coord, controller.signal);
      inFlightRef.current = { key, promise };
      const clearInFlight = () => {
        if (inFlightRef.current?.promise === promise) inFlightRef.current = null;
      };
      promise.then(clearInFlight, clearInFlight);
      return promise;
    },
    [searchKey],
  );

  useEffect(() => {
    const trimmed = query.trim();
    const key = searchKey(trimmed, near ?? undefined);
    if (trimmed.length < MIN_SEARCH_CHARS) {
      setResults([]);
      resultsKeyRef.current = null;
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const found = await runSearch(trimmed, near ?? undefined);
        if (!cancelled) {
          resultsKeyRef.current = key;
          setResults(found);
        }
      } catch (e) {
        if (!cancelled && !isAbortError(e)) {
          setError(e instanceof Error ? e.message : 'Search failed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controllerRef.current?.abort();
    };
  }, [near, query, runSearch, searchKey]);

  const savedItems = useMemo(() => {
    const items: Array<{ id: string; kind: 'home' | 'work'; label: string; place: SavedPlace | null; icon: keyof typeof MaterialIcons.glyphMap; color: string }> = [
      { id: 'dest-home', kind: 'home', label: 'Home', place: homePlace, icon: 'home', color: colors.secondary },
      { id: 'dest-work', kind: 'work', label: 'Work', place: workPlace, icon: 'work', color: colors.primary },
    ];
    return items;
  }, [colors.primary, colors.secondary, homePlace, workPlace]);

  // Show saved shortcuts only when not actively typing a search.
  const showSaved = query.trim().length === 0;
  const showPickOnMap = showSaved && !!onPickOnMap;
  // While changing Home or Work, offering either as the answer would only copy it.
  const showShortcuts = showSaved && !saveAs;
  // Saved places are destinations only; choosing "From" offers Home and Work.
  const showPlaces = showShortcuts && mode === 'destination';
  const mapLabel = saveAs ? `Set ${savedLabel(saveAs)} on map` : 'Select destination on map';
  const order = [
    'dest-search',
    'dest-voice',
    ...(onPickCurrentLocation && !saveAs ? ['dest-current'] : []),
    ...(showPickOnMap ? ['dest-pick-map'] : []),
    ...(showShortcuts ? savedItems.map((i) => i.id) : []),
    ...(showPlaces ? places.map((p) => p.id) : []),
    ...results.map((r) => `res-${r.id}`),
    'dest-close',
  ];

  const submitSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const key = searchKey(trimmed, near ?? undefined);
      const found =
        resultsKeyRef.current === key && results.length > 0
          ? results
          : await runSearch(trimmed, near ?? undefined);
      if (found.length > 0) onPick(found[0]);
      else setError('No places found.');
    } catch (e) {
      if (!isAbortError(e)) setError(e instanceof Error ? e.message : 'Search failed');
    } finally {
      setSubmitting(false);
    }
  };

  const chooseSaved = (item: (typeof savedItems)[number]) => {
    if (item.place) {
      onPick({
        id: item.place.id,
        name: item.place.name,
        subtitle: item.place.subtitle ?? item.label,
        coordinate: { latitude: item.place.latitude, longitude: item.place.longitude },
      });
      return;
    }
    // Not set yet: search for it, and keep what gets picked.
    setQuery('');
    onSetSaved?.(item.kind);
    scope.focus('dest-search');
    setTextEditing(true);
    inputRef.current?.focus();
  };

  const choosePlace = (place: (typeof places)[number]) =>
    onPick({
      id: place.id,
      name: placeTitle(place),
      subtitle: place.subtitle ?? place.name,
      coordinate: { latitude: place.latitude, longitude: place.longitude },
    });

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
      if (id === 'dest-voice') {
        voice.toggle();
        return;
      }
      if (id === 'dest-close') {
        voice.abort();
        inputRef.current?.blur();
        setTextEditing(false);
        onClose();
        return;
      }
      if (id === 'dest-current' && onPickCurrentLocation) {
        inputRef.current?.blur();
        setTextEditing(false);
        onPickCurrentLocation();
        return;
      }
      if (id === 'dest-pick-map' && onPickOnMap) {
        inputRef.current?.blur();
        setTextEditing(false);
        onPickOnMap();
        return;
      }
      const saved = savedItems.find((item) => item.id === id);
      if (saved) return chooseSaved(saved);
      const place = places.find((p) => p.id === id);
      if (place) return choosePlace(place);
      const result = results.find((r) => `res-${r.id}` === id);
      if (result) onPick(result);
    },
    onBack: () => {
      voice.abort();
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

  const voice = useVoiceSearch({
    onPartial: (transcript) => {
      setError(null);
      voice.clearError();
      setQuery(transcript);
    },
    onFinal: (transcript) => {
      setError(null);
      voice.clearError();
      setQuery(transcript);
      // Keep HID D-pad keys live: Down moves from the voice row into the
      // predicted results, Enter picks one, and Enter again re-speaks.
      inputRef.current?.blur();
      setTextEditing(false);
      scope.focus('dest-voice');
    },
  });

  const didAutoFocusRef = useRef(false);
  const scopeFocusRef = useRef(scope.focus);
  scopeFocusRef.current = scope.focus;

  useEffect(() => {
    if (!autoFocus || didAutoFocusRef.current) return;
    didAutoFocusRef.current = true;
    // Expo Go Android: the first focus can show cursor/keyboard while text
    // still isn't routed into the input. Reproduce the manual workaround of
    // tapping away then back into the search field. It all waits for the slide,
    // as a keyboard opening mid-way resizes the screen and stutters it.
    const focusInput = () => {
      scopeFocusRef.current('dest-search');
      setTextEditing(true);
      inputRef.current?.focus();
    };
    const timers = [
      setTimeout(focusInput, SLIDE_MS + 50),
      setTimeout(() => {
        inputRef.current?.blur();
        setTextEditing(false);
      }, SLIDE_MS + 270),
      setTimeout(focusInput, SLIDE_MS + 370),
    ];
    return () => timers.forEach(clearTimeout);
  }, [autoFocus, setTextEditing]);

  const searchFocused = scope.isFocused('dest-search');

  // Keep the highlighted card on screen while moving with the bike buttons.
  useEffect(() => {
    const top = scope.focusedId ? rowTops.current.get(scope.focusedId) : undefined;
    scrollRef.current?.scrollTo({ y: top == null ? 0 : Math.max(0, top - CARD_HEIGHT) });
  }, [scope.focusedId]);

  const slot = (id: string, row: ReactNode) => (
    <View key={id} onLayout={(event) => rowTops.current.set(id, event.nativeEvent.layout.y)}>
      {row}
    </View>
  );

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
        <View
          style={{
            flex: 1,
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            backgroundColor: colors.surfaceContainer,
            borderWidth: 1,
            borderColor: searchFocused ? colors.primary : colors.outlineVariant,
            borderRadius: radius.full,
            ...(searchFocused
              ? {
                  shadowColor: colors.primary,
                  shadowOpacity: 0.4,
                  shadowRadius: 14,
                  shadowOffset: { width: 0, height: 0 },
                  elevation: 8,
                }
              : null),
          }}
        >
          <Pressable
            onPress={() => {
              scope.focus('dest-search');
              setTextEditing(true);
              inputRef.current?.focus();
            }}
            hitSlop={8}
            accessibilityLabel="Focus destination search"
            style={{ paddingVertical: spacing.sm }}
          >
            <MaterialIcons name="search" size={22} color={colors.success} />
          </Pressable>
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            showSoftInputOnFocus
            autoCorrect={false}
            autoCapitalize="none"
            onSubmitEditing={() => void submitSearch()}
            placeholder={
              saveAs
                ? `Search to save ${saveAs}`
                : mode === 'origin'
                  ? 'Search starting point'
                  : 'Search destination'
            }
            placeholderTextColor={colors.onSurfaceVariant}
            selectionColor={colors.primary}
            cursorColor={colors.primary}
            onPressIn={() => {
              scope.focus('dest-search');
              setTextEditing(true);
            }}
            onFocus={() => {
              scope.focus('dest-search');
              setTextEditing(true);
            }}
            onBlur={() => {
              setTextEditing(false);
            }}
            style={[
              type.bodyMd,
              {
                flex: 1,
                alignSelf: 'stretch',
                minWidth: 0,
                minHeight: 44,
                color: colors.onSurface,
                paddingVertical: spacing.sm,
                paddingHorizontal: 0,
              },
            ]}
          />
          {(loading || submitting) && <ActivityIndicator size="small" color={colors.primary} />}
        </View>
        <Focusable
            id="dest-close"
            focus={scope}
            onPress={() => {
              voice.abort();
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

        <Focusable
          id="dest-voice"
          focus={scope}
          onPress={() => {
            inputRef.current?.blur();
            setTextEditing(false);
            voice.toggle();
          }}
          accessibilityLabel="Voice search destination"
          radius={radius.lg}
          style={{
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            backgroundColor: voice.listening ? colors.primaryContainer : colors.surfaceContainer,
            borderColor: voice.listening ? colors.primary : undefined,
          }}
        >
          <MaterialIcons
            name={voice.listening ? 'mic' : voice.supported ? 'mic-none' : 'info-outline'}
            size={22}
            color={voice.supported ? (voice.listening ? colors.onPrimaryContainer : colors.success) : colors.onSurfaceVariant}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={[
                type.bodyMd,
                { color: voice.listening ? colors.onPrimaryContainer : voice.supported ? colors.onSurface : colors.onSurfaceVariant },
              ]}
              numberOfLines={1}
            >
              {!voice.supported
                ? voice.availability === 'expo-go'
                  ? 'Voice search requires a dev build'
                  : voice.availability === 'stale-build'
                    ? 'Rebuild app to enable voice'
                    : 'Voice recognition unavailable'
                : voice.listening
                  ? voice.bluetoothMic || voice.headsetConnected
                    ? 'Listening via Bluetooth mic…'
                    : 'Listening… tap to stop'
                  : voice.headsetConnected
                    ? 'Tap to speak via Bluetooth mic'
                    : 'Tap to speak destination'}
            </Text>
          </View>
          {voice.listening && <ActivityIndicator size="small" color={colors.onPrimaryContainer} />}
        </Focusable>
        {!!voice.error && <Text style={[type.bodySm, { color: colors.error }]}>{voice.error}</Text>}

        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
          showsVerticalScrollIndicator={false}
          // The padding leaves room for the highlight ring inside the list.
          style={{ flex: 1, minHeight: 0, marginHorizontal: -spacing.sm }}
          contentContainerStyle={{ gap: spacing.md, padding: spacing.sm }}
        >
          {onPickCurrentLocation && !saveAs && slot('dest-current',
            <ShortcutCard
              id="dest-current"
              focus={scope}
              label="Current location"
              subtitle="Start from where you are"
              icon="my-location"
              iconColor={colors.primary}
              iconSize={40}
              onPress={() => {
                inputRef.current?.blur();
                setTextEditing(false);
                onPickCurrentLocation();
              }}
              style={{ height: CARD_HEIGHT }}
            />,
          )}

          {showPickOnMap && onPickOnMap && slot('dest-pick-map',
            <ShortcutCard
              id="dest-pick-map"
              focus={scope}
              label={mapLabel}
              subtitle="Long press, then confirm"
              icon="map"
              iconColor={colors.error}
              iconSize={40}
              onPress={() => {
                inputRef.current?.blur();
                setTextEditing(false);
                onPickOnMap();
              }}
              style={{ height: CARD_HEIGHT }}
            />,
          )}

          {showShortcuts && savedItems.map((item) => slot(item.id,
            <ShortcutCard
              id={item.id}
              focus={scope}
              label={item.label}
              subtitle={item.place ? (item.place.subtitle ?? item.place.name) : `Set ${item.label}`}
              mono
              icon={item.icon}
              iconColor={item.color}
              iconSize={40}
              onPress={() => chooseSaved(item)}
              style={{ height: CARD_HEIGHT }}
            />,
          ))}

          {showPlaces && places.map((place) => slot(place.id,
            <ShortcutCard
              id={place.id}
              focus={scope}
              label={placeTitle(place)}
              labelLines={1}
              subtitle={place.customName ? place.name : (place.subtitle ?? '')}
              mono
              icon="bookmark"
              iconColor={colors.tertiary}
              iconSize={40}
              onPress={() => choosePlace(place)}
              style={{ height: CARD_HEIGHT }}
            />,
          ))}

          {!!error && <Text style={[type.bodySm, { color: colors.error }]}>{error}</Text>}

          {results.map((result) => slot(`res-${result.id}`,
            <Focusable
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
            </Focusable>,
          ))}
        </ScrollView>
    </View>
  );
}
