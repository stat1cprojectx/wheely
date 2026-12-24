import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Linking, ScrollView, Text, View } from 'react-native';
import { AppShell } from '../src/components/AppShell';
import { BackDock } from '../src/components/BackDock';
import { ContactPicker } from '../src/components/ContactPicker';
import { MenuRow, type MenuRowProps } from '../src/components/MenuRow';
import { SlideSwap } from '../src/components/SlideSwap';
import { useFocusScope } from '../src/input/useFocusScope';
import { dialContact } from '../src/services/calls';
import { setUpPhoneCalls, usePhoneStore } from '../src/services/phone';
import { MAX_FAVOURITES, useAppStore } from '../src/store/appStore';
import { releaseRinging, useCallStore } from '../src/store/callStore';
import { spacing, type, useTheme } from '../src/theme/tokens';

type Picking = { kind: 'call' } | { kind: 'add' } | { kind: 'replace'; id: string };

const PICKER_TITLE = { call: 'Call a contact', add: 'Add favourite', replace: 'Change favourite' };

export default function ContactsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const favourites = useAppStore((s) => s.favourites);
  const lastContact = useAppStore((s) => s.lastContact);
  const phoneSetup = usePhoneStore((s) => s.setup);
  const addFavourite = useAppStore((s) => s.addFavourite);
  const replaceFavourite = useAppStore((s) => s.replaceFavourite);
  const removeFavourite = useAppStore((s) => s.removeFavourite);
  const [editing, setEditing] = useState(false);
  const [managingId, setManagingId] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const callStatus = useCallStore((s) => s.status);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowTops = useRef(new Map<string, number>());

  const sorted = [...favourites].sort((a, b) => a.name.localeCompare(b.name));
  const managing = favourites.find((favourite) => favourite.id === managingId) ?? null;

  // "Already on a call" no longer applies once it ends.
  useEffect(() => {
    if (callStatus === 'idle') setError(null);
  }, [callStatus]);

  const call = (contact: { name: string; number: string }) => {
    setError(null);
    dialContact(contact).catch((e) => setError(e instanceof Error ? e.message : 'Call failed'));
  };

  const stopManaging = () => {
    if (!managing) return;
    setManagingId(null);
    focus.focus(`fav-${managing.id}`);
  };

  const remove = (id: string) => {
    removeFavourite(id);
    setManagingId(null);
    if (favourites.length <= 1) setEditing(false);
  };

  const back = () => {
    if (managing) stopManaging();
    else if (editing) {
      setEditing(false);
      focus.focus('edit');
    } else router.back();
  };

  type Row = Omit<MenuRowProps, 'focus' | 'style' | 'iconSize'>;
  const row = (values: Omit<Row, 'iconColor' | 'trailingColor' | 'onPress'> & { color?: string; onPress: () => void }): Row => ({
    ...values,
    iconColor: values.color ?? colors.primary,
    trailingColor: colors.onSurfaceVariant,
  });

  const favouriteRows = sorted.map((favourite) =>
    row({
      id: `fav-${favourite.id}`,
      icon: 'person',
      title: favourite.name,
      subtitle: favourite.number,
      trailingIcon: editing ? 'edit' : 'call',
      onPress: () => (editing ? setManagingId(favourite.id) : call(favourite)),
    }),
  );

  let rows: Row[];
  if (managing) {
    rows = [
      row({
        id: 'change',
        icon: 'swap-horiz',
        title: 'Change contact',
        subtitle: managing.name,
        onPress: () => setPicking({ kind: 'replace', id: managing.id }),
      }),
      row({
        id: 'remove',
        icon: 'delete',
        color: colors.error,
        title: 'Remove',
        subtitle: managing.number,
        onPress: () => remove(managing.id),
      }),
      row({ id: 'cancel', icon: 'close', title: 'Cancel', subtitle: 'Keep as it is', onPress: stopManaging }),
    ];
  } else if (editing) {
    rows = [
      ...favouriteRows,
      row({
        id: 'done',
        icon: 'check',
        color: colors.success,
        title: 'Done editing',
        subtitle: 'Back to the list',
        onPress: back,
      }),
    ];
  } else {
    rows = [
      // Shown until real calls work from the bike; gone afterwards.
      ...(phoneSetup === 'permissions' || phoneSetup === 'overlay'
        ? [
            row({
              id: 'setup',
              icon: 'phonelink-setup',
              color: colors.tertiary,
              title: 'Set up bike calls',
              subtitle: phoneSetup === 'permissions' ? 'Allow phone access' : 'Allow display over other apps',
              onPress: () => {
                setUpPhoneCalls().catch(() => setError('Could not set up calls.'));
              },
            }),
            // Android blocks some settings for apps installed from an APK.
            row({
              id: 'restricted',
              icon: 'help-outline',
              color: colors.tertiary,
              title: 'Option greyed out?',
              subtitle: 'App info ⋮ Allow restricted settings',
              onPress: () => {
                Linking.openSettings().catch(() => setError('Could not open app info.'));
              },
            }),
          ]
        : []),
      ...(lastContact
        ? [
            row({
              id: 'last',
              icon: 'history',
              color: colors.success,
              title: `Call ${lastContact.name}`,
              subtitle: `Last contacted • ${lastContact.number}`,
              trailingIcon: 'call',
              onPress: () => call(lastContact),
            }),
          ]
        : []),
      ...favouriteRows,
      ...(favourites.length < MAX_FAVOURITES
        ? [
            row({
              id: 'add',
              icon: 'person-add',
              title: 'Add favourite',
              subtitle: `${favourites.length} of ${MAX_FAVOURITES} set`,
              onPress: () => setPicking({ kind: 'add' }),
            }),
          ]
        : []),
      row({
        id: 'find',
        icon: 'contacts',
        title: 'Find a contact',
        subtitle: 'Call anyone on your phone',
        onPress: () => setPicking({ kind: 'call' }),
      }),
      ...(favourites.length > 0
        ? [
            row({
              id: 'edit',
              icon: 'edit',
              title: 'Edit favourites',
              subtitle: 'Change or remove',
              onPress: () => setEditing(true),
            }),
          ]
        : []),
    ];
  }

  const focus = useFocusScope({
    id: 'contacts',
    priority: 0,
    order: [...rows.map((r) => r.id), 'go-back'],
    onEnter: (id) => {
      if (id === 'go-back') return back();
      rows.find((r) => r.id === id)?.onPress();
    },
    onBack: () => {
      back();
      return true;
    },
  });

  // Keep the highlighted row on screen while moving with the bike buttons.
  useEffect(() => {
    const top = focus.focusedId ? rowTops.current.get(focus.focusedId) : undefined;
    if (top != null) scrollRef.current?.scrollTo({ y: Math.max(0, top - 96) });
  }, [focus.focusedId]);

  // Hardware/gesture Back steps out of edit mode before leaving the screen.
  useEffect(() => {
    if (picking || (!editing && !managing)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      releaseRinging();
      back();
      return true;
    });
    return () => sub.remove();
  });

  const pick = (contact: { name: string; number: string }) => {
    const target = picking;
    setPicking(null);
    setManagingId(null);
    if (target?.kind === 'call') call(contact);
    if (target?.kind === 'add') addFavourite(contact);
    if (target?.kind === 'replace') replaceFavourite(target.id, contact);
  };

  return (
    <AppShell footer={picking ? null : <BackDock focus={focus} onBack={back} />}>
      <SlideSwap
        viewKey={picking ? 'picker' : 'list'}
        depth={picking ? 1 : 0}
        background={colors.background}
        style={{ flex: 1 }}
      >
      {picking ? (
        <ContactPicker
          title={PICKER_TITLE[picking.kind]}
          excludeNumbers={
            picking.kind === 'call'
              ? []
              : favourites
                  .filter((favourite) => picking.kind !== 'replace' || favourite.id !== picking.id)
                  .map((favourite) => favourite.number)
          }
          onPick={pick}
          onClose={() => setPicking(null)}
        />
      ) : (
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Text style={[type.titleLg, { color: colors.onSurface }]}>
            {managing ? managing.name : editing ? 'Edit favourites' : 'Call someone?'}
          </Text>
          {!!error && <Text style={[type.bodySm, { color: colors.error }]}>{error}</Text>}
          <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 4, gap: spacing.md }}>
            {rows.map(({ id, ...props }) => (
              <View key={id} onLayout={(event) => rowTops.current.set(id, event.nativeEvent.layout.y)}>
                <MenuRow id={id} focus={focus} iconSize={36} style={{ flex: 0, height: 88 }} {...props} />
              </View>
            ))}
          </ScrollView>
        </View>
      )}
      </SlideSwap>
    </AppShell>
  );
}
