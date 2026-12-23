import { useEffect, useState } from 'react';
import { phoneKey } from './calls';

async function findPhoto(number: string) {
  // Loaded on demand: a dev build made before this module was added lacks it.
  const { Contact, ContactField, getPermissionsAsync } =
    require('expo-contacts') as typeof import('expo-contacts');
  // Never raise a permission dialog on top of a ringing call.
  if (!(await getPermissionsAsync()).granted) return null;
  const key = phoneKey(number);
  const contacts = await Contact.getAllDetails([ContactField.PHONES, ContactField.THUMBNAIL]);
  const match = contacts.find((contact) =>
    contact.phones?.some((phone) => phone.number && phoneKey(phone.number) === key),
  );
  return match?.thumbnail ?? null;
}

/** Photo of the phone contact with this number, when there is one. */
export function useCallerPhoto(number: string) {
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPhoto(null);
    findPhoto(number)
      .then((uri) => {
        if (!cancelled) setPhoto(uri);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [number]);

  return photo;
}
