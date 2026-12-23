import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Text, TextInput, View } from 'react-native';
import { useFocusScope } from '../input/useFocusScope';
import { phoneKey } from '../services/calls';
import { useAppStore } from '../store/appStore';
import { consumeCallBack } from '../store/callStore';
import { radius, spacing, type, useTheme } from '../theme/tokens';
import { Focusable } from './Focusable';

/** Fixed so the list can scroll to the highlighted row without measuring it. */
const ROW_HEIGHT = 72;

type Entry = { id: string; name: string; numbers: { number: string; label: string }[] };

type Props = {
  title: string;
  /** Numbers already used by other favourites; they are left out. */
  excludeNumbers?: string[];
  onPick: (contact: { name: string; number: string }) => void;
  onClose: () => void;
};

async function loadContacts(): Promise<Entry[]> {
  // Loaded on demand: a dev build made before this module was added lacks it.
  const { Contact, ContactField, requestPermissionsAsync } =
    require('expo-contacts') as typeof import('expo-contacts');
  const permission = await requestPermissionsAsync();
  if (!permission.granted) throw new Error('Allow contacts access in Android settings to pick a contact.');
  const contacts = await Contact.getAllDetails([ContactField.FULL_NAME, ContactField.PHONES]);
  return contacts
    .map((contact) => {
      const numbers = new Map<string, { number: string; label: string }>();
      for (const phone of contact.phones ?? []) {
        const number = phone.number?.trim();
        // The same number is often stored twice (with and without +91).
        if (number && phoneKey(number) && !numbers.has(phoneKey(number))) {
          numbers.set(phoneKey(number), { number, label: phone.label ?? 'phone' });
        }
      }
      const list = [...numbers.values()];
      return { id: contact.id, name: contact.fullName?.trim() || list[0]?.number || '', numbers: list };
    })
    .filter((entry) => entry.numbers.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Full-screen, button-friendly list of the phone's contacts. */
export function ContactPicker({ title, excludeNumbers = [], onPick, onClose }: Props) {
  const { colors } = useTheme();
  const setTextEditing = useAppStore((s) => s.setTextEditing);
  const [contacts, setContacts] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Entry | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const listRef = useRef<FlatList>(null);

  const excluded = new Set(excludeNumbers.map(phoneKey));
  const search = query.trim().toLowerCase();
  const digits = search.replace(/\D/g, '');
  const matches = (contacts ?? [])
    .map((entry) => ({ ...entry, numbers: entry.numbers.filter((n) => !excluded.has(phoneKey(n.number))) }))
    .filter(
      (entry) =>
        entry.numbers.length > 0 &&
        (!search ||
          entry.name.toLowerCase().includes(search) ||
          (!!digits && entry.numbers.some((n) => n.number.replace(/\D/g, '').includes(digits)))),
    );

  const rows = selected
    ? selected.numbers.map((n) => ({
        id: `number-${phoneKey(n.number)}`,
        title: n.number,
        subtitle: n.label,
        choose: () => onPick({ name: selected.name, number: n.number }),
      }))
    : matches.map((entry) => ({
        id: `contact-${entry.id}`,
        title: entry.name,
        subtitle: entry.numbers.length > 1 ? `${entry.numbers.length} numbers` : entry.numbers[0].number,
        choose: () => {
          if (entry.numbers.length === 1) onPick({ name: entry.name, number: entry.numbers[0].number });
          else setSelected(entry);
        },
      }));

  const stopTyping = () => {
    inputRef.current?.blur();
    setTextEditing(false);
  };
  const startTyping = () => {
    setTextEditing(true);
    inputRef.current?.focus();
  };

  const back = () => {
    stopTyping();
    if (selected) {
      setSelected(null);
      scope.focus(`contact-${selected.id}`);
    } else {
      onClose();
    }
  };

  const order = [...(selected ? [] : ['contact-search']), ...rows.map((row) => row.id), 'contact-close'];

  const scope = useFocusScope({
    id: 'contact-picker',
    priority: 10,
    order,
    initial: 'contact-search',
    onEnter: (id) => {
      if (id === 'contact-close') return back();
      if (id === 'contact-search') return startTyping();
      rows.find((row) => row.id === id)?.choose();
    },
    onBack: () => {
      back();
      return true;
    },
    onFocusChange: (id) => {
      if (id !== 'contact-search') stopTyping();
    },
  });

  useEffect(() => {
    let cancelled = false;
    loadContacts()
      .then((entries) => {
        if (cancelled) return;
        setContacts(entries);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not read contacts.');
      });
    return () => {
      cancelled = true;
      setTextEditing(false);
    };
  }, [setTextEditing]);

  // Highlight the first contact once loaded, unless the rider started searching.
  const firstId = rows[0]?.id;
  useEffect(() => {
    if (contacts && !query && !selected && scope.focusedId === 'contact-search' && firstId) scope.focus(firstId);
  }, [contacts]);

  useEffect(() => {
    if (selected) scope.focus(`number-${phoneKey(selected.numbers[0].number)}`);
  }, [selected]);

  const focusedIndex = rows.findIndex((row) => row.id === scope.focusedId);
  useEffect(() => {
    if (focusedIndex >= 0) listRef.current?.scrollToIndex({ index: focusedIndex, viewPosition: 0.5 });
  }, [focusedIndex]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!consumeCallBack()) back();
      return true;
    });
    return () => sub.remove();
  });

  return (
    <View style={{ flex: 1, gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text style={[type.titleLg, { flex: 1, color: colors.onSurface }]} numberOfLines={1}>
          {selected ? selected.name : title}
        </Text>
        <Focusable
          id="contact-close"
          focus={scope}
          onPress={back}
          accessibilityLabel={selected ? 'Back to contacts' : 'Close contacts'}
          radius={radius.full}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainer }}
        >
          <MaterialIcons name={selected ? 'arrow-back' : 'close'} size={22} color={colors.onSurfaceVariant} />
        </Focusable>
      </View>

      {!selected && (
        <Focusable
          id="contact-search"
          focus={scope}
          onPress={startTyping}
          radius={radius.full}
          style={{
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.outlineVariant,
          }}
        >
          <MaterialIcons name="search" size={22} color={colors.success} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            placeholder="Search name or number"
            placeholderTextColor={colors.onSurfaceVariant}
            selectionColor={colors.primary}
            cursorColor={colors.primary}
            autoCorrect={false}
            returnKeyType="search"
            onFocus={() => {
              scope.focus('contact-search');
              setTextEditing(true);
            }}
            onBlur={() => setTextEditing(false)}
            style={[type.bodyMd, { flex: 1, minWidth: 0, color: colors.onSurface, paddingVertical: spacing.sm }]}
          />
        </Focusable>
      )}

      {!!error && <Text style={[type.bodyMd, { color: colors.error }]}>{error}</Text>}
      {!contacts && !error && <ActivityIndicator size="large" color={colors.primary} />}
      {contacts && rows.length === 0 && (
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>No contacts with a number found.</Text>
      )}

      <FlatList
        ref={listRef}
        data={rows}
        extraData={scope.focusedId}
        keyExtractor={(row) => row.id}
        keyboardShouldPersistTaps="handled"
        getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
        renderItem={({ item }) => (
          // The padding leaves room for the focus ring inside the fixed row.
          <View style={{ height: ROW_HEIGHT, padding: 4 }}>
            <Focusable
              id={item.id}
              focus={scope}
              onPress={item.choose}
              style={{
                flex: 1,
                justifyContent: 'center',
                paddingHorizontal: spacing.md,
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.outlineVariant,
              }}
            >
              <Text style={[type.titleMd, { color: colors.onSurface }]} numberOfLines={1}>{item.title}</Text>
              <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{item.subtitle}</Text>
            </Focusable>
          </View>
        )}
      />
    </View>
  );
}
