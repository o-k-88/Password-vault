import { type FormEvent, useState } from 'react';
import type { Entry, EntryInput } from '../shared/types.ts';

interface Props {
  initial: EntryInput & { updatedAt?: string };
  folders: string[];
  onDirty: (dirty: boolean) => void;
  onSaved: (entry: Entry) => Promise<void>;
  onDeleted: () => Promise<void>;
}

export function EntryForm({ initial, folders, onDirty, onSaved, onDeleted }: Props) {
  const [entry, setEntry] = useState(initial);
  const [visible, setVisible] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState('');

  function set(field: keyof EntryInput, value: string) {
    setEntry((current) => ({ ...current, [field]: value }));
    setChanged(true);
    onDirty(true);
    setMessage('');
  }

  async function attempt(action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void attempt(async () => onSaved(await window.vault.save(entry)));
  }

  // Copy uses the saved value, so it is unavailable while there are unsaved edits.
  const copy = (field: 'username' | 'password') => (
    <button
      type="button"
      aria-label={`Copy ${field}`}
      disabled={!entry.id || changed || !entry[field]}
      onClick={() =>
        void attempt(async () => {
          await window.vault.copy(entry.id!, field);
          setMessage(field === 'password' ? 'Password copied. Clipboard clears in 30 seconds.' : 'Username copied.');
        })
      }
    >
      Copy
    </button>
  );

  return (
    <form onSubmit={submit}>
      <h2>{entry.id ? 'Edit entry' : 'New entry'}</h2>
      <label>
        Title
        <input required autoFocus={!entry.id} value={entry.title} onChange={(e) => set('title', e.target.value)} />
      </label>
      <label>
        Folder
        <select value={entry.folder} onChange={(e) => set('folder', e.target.value)}>
          <option value="">(no folder)</option>
          {folders.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
      </label>
      <label htmlFor="username">Username / email</label>
      <div className="row">
        <input id="username" value={entry.username} onChange={(e) => set('username', e.target.value)} />
        {copy('username')}
      </div>
      <label htmlFor="password">Password</label>
      <div className="row">
        <input
          id="password"
          type={visible ? 'text' : 'password'}
          spellCheck={false}
          value={entry.password}
          onChange={(e) => set('password', e.target.value)}
        />
        <button type="button" onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
        <button type="button" onClick={() => void attempt(async () => set('password', await window.vault.generatePassword()))}>
          Generate
        </button>
        {copy('password')}
      </div>
      <label>
        URL (optional)
        <input value={entry.url} onChange={(e) => set('url', e.target.value)} />
      </label>
      <label>
        Description (optional)
        <textarea rows={3} value={entry.description} onChange={(e) => set('description', e.target.value)} />
      </label>
      {entry.updatedAt && <p className="muted">Last updated: {new Date(entry.updatedAt).toLocaleString()}</p>}
      <div className="row">
        <button className="primary">Save</button>
        {entry.id &&
          (confirming ? (
            <>
              <span>Delete permanently?</span>
              <button type="button" className="danger" onClick={() => void attempt(async () => {
                await window.vault.remove(entry.id!);
                await onDeleted();
              })}>
                Yes, delete
              </button>
              <button type="button" onClick={() => setConfirming(false)}>Cancel</button>
            </>
          ) : (
            <button type="button" className="danger" onClick={() => setConfirming(true)}>Delete</button>
          ))}
      </div>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
