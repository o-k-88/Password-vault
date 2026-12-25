import { type FormEvent, useState } from 'react';

export function PasswordDialog({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (next !== repeat) return setError('The new passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await window.vault.changePassword(current, next);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="overlay">
      <form className="dialog" onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && !busy && onCancel()}>
        <h2>Change master password</h2>
        <label>
          Current password
          <input type="password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label>
          New password (at least 10 characters)
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <label>
          Repeat new password
          <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
          <button className="primary" disabled={busy || !current || !next || !repeat}>
            {busy ? 'Working…' : 'Change password'}
          </button>
        </div>
      </form>
    </div>
  );
}
