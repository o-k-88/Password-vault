import { type FormEvent, useState } from 'react';

export type FolderAction =
  | { type: 'create'; parent: string }
  | { type: 'rename'; path: string }
  | { type: 'delete'; path: string };

interface Props {
  action: FolderAction;
  onCancel: () => void;
  /** Receives the folder to select afterwards. */
  onDone: (folder: string) => Promise<void>;
}

export function FolderDialog({ action, onCancel, onDone }: Props) {
  const [name, setName] = useState(
    action.type === 'create' ? (action.parent ? `${action.parent}/` : '') : action.path,
  );
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      if (action.type === 'create') await onDone(await window.vault.createFolder(name));
      else if (action.type === 'rename') await onDone(await window.vault.renameFolder(action.path, name));
      else {
        await window.vault.removeFolder(action.path);
        await onDone('');
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="overlay">
      <form className="dialog" onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
        {action.type === 'delete' ? (
          <p>Delete the folder “{action.path}”? Its entries and subfolders move up one level.</p>
        ) : (
          <label>
            {action.type === 'create' ? 'New folder' : 'Rename folder'}
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            <small className="muted">Use / for a folder inside a folder, e.g. emails/work</small>
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" onClick={onCancel}>Cancel</button>
          <button className={action.type === 'delete' ? 'danger' : 'primary'}>
            {action.type === 'delete' ? 'Delete folder' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
