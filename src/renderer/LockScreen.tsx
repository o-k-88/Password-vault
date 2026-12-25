import { type FormEvent, useState } from 'react';
import type { VaultStatus } from '../shared/types.ts';

export function LockScreen({ status, onChange }: { status: VaultStatus; onChange: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const creating = !status.exists;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (creating && password !== confirm) return setError('The passwords do not match.');
    void run(() => (creating ? window.vault.create(password) : window.vault.unlock(password)));
  }

  return (
    <main className="lock">
      <h1>{creating ? 'Create your vault' : 'Unlock your vault'}</h1>
      {creating && (
        <p>
          Choose a master password of at least 10 characters. <strong>If you forget it, your data cannot be recovered.</strong>
        </p>
      )}
      <form onSubmit={submit}>
        <label>
          Master password
          <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {creating && (
          <label>
            Repeat master password
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
        )}
        <button className="primary" disabled={busy || !password}>
          {busy ? 'Working…' : creating ? 'Create vault' : 'Unlock'}
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="path">{status.path}</p>
      {status.inOneDrive && <p className="error">This location is inside OneDrive, so the file will be synced.</p>}
      <div className="row">
        <button disabled={busy} onClick={() => void run(window.vault.chooseExisting)}>Open another vault…</button>
        <button disabled={busy} onClick={() => void run(window.vault.chooseNew)}>New vault location…</button>
      </div>
    </main>
  );
}
