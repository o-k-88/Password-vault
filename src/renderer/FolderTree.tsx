import { useEffect, useState } from 'react';
import type { EntrySummary } from '../shared/types.ts';

interface Props {
  folders: string[];
  entries: EntrySummary[];
  searching: boolean;
  selectedFolder: string;
  selectedEntry?: string;
  onFolder: (path: string) => void;
  onEntry: (id: string) => void;
}

export function FolderTree({ folders, entries, searching, selectedFolder, selectedEntry, onFolder, onEntry }: Props) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());

  // A new or renamed subfolder gets selected, so open its parents to keep it visible.
  useEffect(() => {
    const parents = selectedFolder.split('/').slice(0, -1);
    if (!parents.length) return;
    setOpened((prev) => new Set([...prev, ...parents.map((_, i) => parents.slice(0, i + 1).join('/'))]));
  }, [selectedFolder]);

  function toggle(path: string) {
    // Clicking selects a folder; clicking the selected one again clears the selection too.
    const next = new Set(opened);
    if (!next.delete(path)) next.add(path);
    setOpened(next);
    onFolder(!next.has(path) && path === selectedFolder ? '' : path);
  }

  function level(parent: string) {
    const children = folders.filter((f) => f.split('/').slice(0, -1).join('/') === parent);
    return (
      <>
        {children.map((path) => {
          // While searching, show only folders that lead to a match, all open.
          if (searching && !entries.some((e) => e.folder === path || e.folder.startsWith(`${path}/`))) return null;
          const open = searching || opened.has(path);
          return (
            <li key={path}>
              <button
                className={path === selectedFolder ? 'item folder active' : 'item folder'}
                aria-expanded={open}
                onClick={() => toggle(path)}
              >
                <span>{open ? '▾' : '▸'} {path.split('/').at(-1)}</span>
              </button>
              {open && <ul>{level(path)}</ul>}
            </li>
          );
        })}
        {entries
          .filter((e) => e.folder === parent)
          .map((e) => (
            <li key={e.id}>
              <button className={selectedEntry === e.id ? 'item active' : 'item'} onClick={() => onEntry(e.id)}>
                <span>{e.title}</span>
                <small>{e.username}</small>
              </button>
            </li>
          ))}
      </>
    );
  }

  return <ul className="tree">{level('')}</ul>;
}
