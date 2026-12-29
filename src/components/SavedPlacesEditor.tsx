import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusScope } from '../input/useFocusScope';
import { placeTitle, sortPlaces } from '../services/savedPlaces';
import { useAppStore } from '../store/appStore';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { BackDock } from './BackDock';
import { MenuRow, type MenuRowProps } from './MenuRow';

type Props = {
  onClose: () => void;
  onAdd: () => void;
  /** Row highlighted on opening: the one just added, or Add itself. */
  initialFocusId?: string;
  /** Filled with this screen's Back step, for the screen's hardware Back handler. */
  backRef: RefObject<(() => boolean) | null>;
};

type Row = Omit<MenuRowProps, 'focus' | 'style' | 'iconSize' | 'iconColor' | 'trailingColor'> & { color?: string };

/** More's Update Saved Places: add one, or pick one to rename or delete. */
export function SavedPlacesEditor({ onClose, onAdd, initialFocusId = 'add', backRef }: Props) {
  const { colors } = useTheme();
  const savedPlaces = useAppStore((s) => s.savedPlaces);
  const updateSavedPlace = useAppStore((s) => s.updateSavedPlace);
  const removeSavedPlace = useAppStore((s) => s.removeSavedPlace);
  const setTextEditing = useAppStore((s) => s.setTextEditing);
  const places = useMemo(() => sortPlaces(savedPlaces), [savedPlaces]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [step, setStep] = useState<'actions' | 'rename' | 'delete'>('actions');
  const [name, setName] = useState('');
  const selected = places.find((p) => p.id === selectedId) ?? null;
  const renaming = !!selected && step === 'rename';
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowTops = useRef(new Map<string, number>());

  const stopTyping = () => {
    inputRef.current?.blur();
    setTextEditing(false);
  };
  useEffect(() => () => setTextEditing(false), [setTextEditing]);

  const back = () => {
    stopTyping();
    if (!selected) onClose();
    else if (step === 'actions') {
      setSelectedId(null);
      focus.focus(selected.id);
    } else {
      setStep('actions');
      focus.focus(step);
    }
  };

  const saveName = () => {
    if (!selected) return;
    const typed = name.trim();
    // An empty name, or the maps name, means no name of the rider's own.
    updateSavedPlace(selected.id, { customName: typed && typed !== selected.name ? typed : undefined });
    stopTyping();
    setSelectedId(null);
    focus.focus(selected.id);
  };

  const remove = () => {
    if (!selected) return;
    const at = places.indexOf(selected);
    const next = places[at + 1] ?? places[at - 1];
    removeSavedPlace(selected.id);
    setSelectedId(null);
    if (next) focus.focus(next.id);
    else focus.focus('add');
  };

  const rows: Row[] = !selected
    ? [
        { id: 'add', icon: 'add', color: colors.success, title: 'Add saved place', subtitle: 'Search or pick on the map', onPress: onAdd },
        ...places.map((place): Row => ({
          id: place.id,
          icon: 'bookmark',
          color: colors.tertiary,
          title: placeTitle(place),
          subtitle: place.customName ? place.name : (place.subtitle ?? ''),
          trailingIcon: 'edit',
          onPress: () => {
            setSelectedId(place.id);
            setStep('actions');
            focus.focus('rename');
          },
        })),
      ]
    : step === 'actions'
      ? [
          {
            id: 'rename',
            icon: 'drive-file-rename-outline',
            title: 'Rename',
            subtitle: placeTitle(selected),
            onPress: () => {
              setName(placeTitle(selected));
              setStep('rename');
              focus.focus('name');
            },
          },
          {
            id: 'delete',
            icon: 'delete',
            color: colors.error,
            title: 'Delete',
            subtitle: selected.subtitle ?? selected.name,
            onPress: () => {
              setStep('delete');
              focus.focus('keep');
            },
          },
          { id: 'cancel', icon: 'close', title: 'Cancel', subtitle: 'Keep as it is', onPress: back },
        ]
      : step === 'delete'
        ? [
            { id: 'keep', icon: 'close', title: 'Keep it', subtitle: placeTitle(selected), onPress: back },
            { id: 'confirm-delete', icon: 'delete-forever', color: colors.error, title: 'Yes, delete', subtitle: 'This cannot be undone', onPress: remove },
          ]
        : [
            { id: 'save-name', icon: 'check', color: colors.success, title: 'Save name', subtitle: 'Leave empty for the maps name', onPress: saveName },
            { id: 'cancel', icon: 'close', title: 'Cancel', subtitle: 'Keep the old name', onPress: back },
          ];

  const focus = useFocusScope({
    id: 'saved-places-edit',
    priority: 10,
    order: [...(renaming ? ['name'] : []), ...rows.map((r) => r.id), 'go-back'],
    initial: initialFocusId,
    onEnter: (id) => {
      if (id === 'go-back') back();
      else if (id === 'name') inputRef.current?.focus();
      else rows.find((r) => r.id === id)?.onPress();
    },
    onBack: () => {
      back();
      return true;
    },
    onFocusChange: (id) => {
      if (id !== 'name') stopTyping();
    },
  });

  useEffect(() => {
    backRef.current = () => {
      back();
      return true;
    };
    return () => {
      backRef.current = null;
    };
  });

  // Open the keyboard once the rename field is on screen.
  useEffect(() => {
    if (!renaming) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [renaming]);

  // Keep the highlighted row on screen while moving with the bike buttons.
  useEffect(() => {
    // Go Back sits outside the list, which stays where it is.
    if (focus.focusedId === 'go-back') return;
    const top = focus.focusedId ? rowTops.current.get(focus.focusedId) : undefined;
    scrollRef.current?.scrollTo({ y: top == null ? 0 : Math.max(0, top - 88) });
  }, [focus.focusedId]);

  return (
    <View style={{ flex: 1, gap: spacing.sm }}>
      <Text style={[type.titleLg, { color: colors.onSurface }]} numberOfLines={1}>
        {selected ? placeTitle(selected) : 'Saved places'}
      </Text>
      {renaming && (
        <TextInput
          ref={inputRef}
          value={name}
          onChangeText={setName}
          onFocus={() => {
            focus.focus('name');
            setTextEditing(true);
          }}
          onBlur={() => setTextEditing(false)}
          onSubmitEditing={saveName}
          returnKeyType="done"
          selectTextOnFocus
          placeholder={selected.name}
          placeholderTextColor={colors.onSurfaceVariant}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          accessibilityLabel="Saved place name"
          style={[
            type.bodyMd,
            {
              minHeight: 52,
              paddingHorizontal: spacing.md,
              color: colors.onSurface,
              backgroundColor: colors.surfaceContainer,
              borderWidth: 2,
              borderColor: focus.isFocused('name') ? colors.primary : colors.outlineVariant,
              borderRadius: radius.lg,
            },
          ]}
        />
      )}
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={{ flex: 1, marginHorizontal: -spacing.sm }}
        contentContainerStyle={{ gap: spacing.md, padding: spacing.sm }}
      >
        {rows.map(({ id, color, ...props }) => (
          <View
            key={id}
            onLayout={(event) => {
              const { y } = event.nativeEvent.layout;
              rowTops.current.set(id, y);
              // The first highlight is set before the rows have a position to scroll to.
              if (id === initialFocusId && focus.isFocused(id)) {
                scrollRef.current?.scrollTo({ y: Math.max(0, y - 88), animated: false });
              }
            }}
          >
            <MenuRow
              id={id}
              focus={focus}
              iconSize={36}
              titleLines={1}
              iconColor={color ?? colors.primary}
              trailingColor={colors.onSurfaceVariant}
              style={{ flex: 0, height: 88 }}
              {...props}
            />
          </View>
        ))}
      </ScrollView>
      <BackDock focus={focus} onBack={back} />
    </View>
  );
}
