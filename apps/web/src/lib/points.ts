import type { PointsBalance } from '@leap/shared';
import { useEffect, useState } from 'preact/hooks';
import { api } from './api';

// A module-level store, so the header balance and the Points page stay in sync.
let balance: PointsBalance | null = null;
const listeners = new Set<(b: PointsBalance | null) => void>();

/** Refetches the logged-in user's balance and updates every `usePoints()` user. */
export async function refreshPoints() {
  try {
    balance = await api.me.points();
  } catch {
    balance = null;
  }
  listeners.forEach((l) => l(balance));
}

/** The current balance; refetched whenever `refreshKey` changes (e.g. on navigation). */
export function usePoints(refreshKey?: unknown) {
  const [value, setValue] = useState(balance);
  useEffect(() => {
    listeners.add(setValue);
    return () => void listeners.delete(setValue);
  }, []);
  useEffect(() => {
    void refreshPoints();
  }, [refreshKey]);
  return value;
}
