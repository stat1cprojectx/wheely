import { create } from 'zustand';
import type { LatLng } from '../services/location';
import type { PlaceResult, RoutePlan } from '../services/routing';

type NavState = {
  current: LatLng | null;
  route: RoutePlan | null;
  loading: boolean;
  error: string | null;
  follow: boolean;
  setCurrent: (current: LatLng | null) => void;
  setRoute: (route: RoutePlan | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setFollow: (follow: boolean) => void;
  clear: () => void;
};

export const useNavigationStore = create<NavState>((set) => ({
  current: null,
  route: null,
  loading: false,
  error: null,
  follow: true,
  setCurrent: (current) => set({ current }),
  setRoute: (route) => set({ route, error: null }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),
  setFollow: (follow) => set({ follow }),
  // The last position goes too: the next trip must not start from it.
  clear: () => set({ current: null, route: null, loading: false, error: null, follow: true }),
}));
