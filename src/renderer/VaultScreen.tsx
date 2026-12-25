import { useCallback, useEffect, useState } from 'react';
import type { EntryInput, EntrySummary, VaultStatus } from '../shared/types.ts';
import { EntryForm } from './EntryForm.tsx';
import { FolderDialog, type FolderAction } from './FolderDialog.tsx';
import { FolderTree } from './FolderTree.tsx';
import { PasswordDialog } from './PasswordDialog.tsx';

const BLANK: EntryInput = { title: '', username: '', password: '', url: '', description: '', folder: '' };

export function VaultScreen({ status }: { status: VaultStatus }) {
  const [entries, setEntries] = useState<EntrySummary[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState('');
  const [folderAction, setFolderAction] = useState<FolderAction | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<{ entry: EntryInput & { updatedAt?: string }; key: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [notice, setNotice] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const reload = useCallback(async () => {
    setEntries(await window.vault.list());
    setFolders(await window.vault.folders());
  }, []);
  useEffect(() => void reload(), [reload]);

  useEffect(() => window.vault.setUnsaved(dirty), [dirty]);

  const show = (entry: (EntryInput & { updatedAt?: string }) | null) => {
    setDirty(false);
    setSelected(entry && { entry, key: Date.now() });
  };
  /** Runs the action now, or asks first if there are unsaved edits. */
  const guard = (action: () => void) => (dirty ? setPending(() => action) : action());

  async function saveCopy() {
    try {
      const path = await window.vault.saveCopy();
      if (path) setNotice(`Copy saved to ${path}`);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  const needle = query.trim().toLowerCase();
  const visible = entries.filter((e) =>
    [e.title, e.username, e.url, e.description, e.folder].some((v) => v.toLowerCase().includes(needle)),
  );

  return (
    <div className="vault">
      <aside>
        <input type="search" placeholder="Search" aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="primary" onClick={() => guard(() => show({ ...BLANK, folder }))}>+ Add entry</button>
        <button onClick={() => guard(() => setFolderAction({ type: 'create', parent: folder }))}>+ New folder</button>
        <FolderTree
          folders={folders}
          entries={visible}
          searching={needle !== ''}
          selectedFolder={folder}
          selectedEntry={selected?.entry.id}
          onFolder={setFolder}
          onEntry={(id) => guard(() => void window.vault.get(id).then(show))}
        />
        {!entries.length && !folders.length && <p className="muted">No entries yet.</p>}
        {needle && !visible.length && <p className="muted">No matches.</p>}
        {folder && (
          <div className="row">
            <button onClick={() => guard(() => setFolderAction({ type: 'rename', path: folder }))}>Rename folder</button>
            <button onClick={() => guard(() => setFolderAction({ type: 'delete', path: folder }))}>Delete folder</button>
          </div>
        )}
        <div className="row">
          <button onClick={() => guard(() => void window.vault.lock())}>Lock</button>
          <button onClick={() => void saveCopy()}>Save a copy…</button>
        </div>
        <button
          onClick={() => {
            setNotice('');
            setChangingPassword(true);
          }}
        >
          Change master password…
        </button>
        {notice && <p className="muted" role="status">{notice}</p>}
        {status.inOneDrive && <p className="error">This vault is inside OneDrive.</p>}
      </aside>
      <section>
        {selected ? (
          <EntryForm
            key={selected.key}
            initial={selected.entry}
            folders={folders}
            onDirty={setDirty}
            onSaved={async (entry) => {
              show(entry);
              await reload();
            }}
            onDeleted={async () => {
              show(null);
              await reload();
            }}
          />
        ) : (
          <p className="muted">Select an entry, or add a new one.</p>
        )}
      </section>
      {changingPassword && (
        <PasswordDialog
          onCancel={() => setChangingPassword(false)}
          onDone={() => {
            setChangingPassword(false);
            setNotice('Master password changed. Older copies still use the old one.');
          }}
        />
      )}
      {folderAction && (
        <FolderDialog
          action={folderAction}
          onCancel={() => setFolderAction(null)}
          onDone={async (next) => {
            setFolderAction(null);
            setFolder(next);
            // An open form may still name the old folder, so close it.
            if (folderAction.type !== 'create') show(null);
            await reload();
          }}
        />
      )}
      {pending && (
        <div className="overlay">
          <div className="dialog" role="alertdialog">
            <p>Discard your unsaved changes?</p>
            <div className="row">
              <button onClick={() => setPending(null)}>Keep editing</button>
              <button
                className="danger"
                onClick={() => {
                  setPending(null);
                  setDirty(false);
                  pending();
                }}
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
