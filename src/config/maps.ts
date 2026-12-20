export const GOOGLE_MAPS_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
export const hasGoogleKey = GOOGLE_MAPS_KEY.trim().length > 0;
