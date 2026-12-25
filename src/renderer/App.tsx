import { useCallback, useEffect, useState } from 'react';
import type { VaultStatus } from '../shared/types.ts';
import { LockScreen } from './LockScreen.tsx';
import { VaultScreen } from './VaultScreen.tsx';

export function App() {
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const refresh = useCallback(() => void window.vault.status().then(setStatus), []);

  useEffect(() => {
    refresh();
    return window.vault.onLocked(refresh);
  }, [refresh]);

  useEffect(() => {
    const events = ['keydown', 'mousedown', 'mousemove', 'wheel'] as const;
    let last = 0;
    const touch = () => {
      if (Date.now() - last < 5000) return;
      last = Date.now();
      window.vault.touch();
    };
    events.forEach((name) => addEventListener(name, touch));
    return () => events.forEach((name) => removeEventListener(name, touch));
  }, []);

  if (!status) return null;
  return status.unlocked ? (
    <VaultScreen status={status} />
  ) : (
    <LockScreen key={status.path} status={status} onChange={refresh} />
  );
}
