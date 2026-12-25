export interface EntryInput {
  id?: string;
  title: string;
  username: string;
  password: string;
  url: string;
  description: string;
  /** Folder path such as "emails/work"; empty means the top level. */
  folder: string;
}

export interface Entry extends EntryInput {
  id: string;
  updatedAt: string;
}

/** What the list shows: everything except the password. */
export type EntrySummary = Omit<Entry, 'password'>;

export interface VaultStatus {
  path: string;
  exists: boolean;
  unlocked: boolean;
  inOneDrive: boolean;
}

export interface VaultApi {
  status(): Promise<VaultStatus>;
  create(masterPassword: string): Promise<void>;
  unlock(masterPassword: string): Promise<void>;
  lock(): Promise<void>;
  chooseExisting(): Promise<void>;
  chooseNew(): Promise<void>;
  saveCopy(): Promise<string | null>;
  list(): Promise<EntrySummary[]>;
  get(id: string): Promise<Entry>;
  save(entry: EntryInput): Promise<Entry>;
  remove(id: string): Promise<void>;
  copy(id: string, field: 'username' | 'password'): Promise<void>;
  generatePassword(): Promise<string>;
  folders(): Promise<string[]>;
  createFolder(path: string): Promise<string>;
  renameFolder(from: string, to: string): Promise<string>;
  removeFolder(path: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  /** Tells the main process whether closing would lose edits. */
  setUnsaved(unsaved: boolean): void;
  touch(): void;
  onLocked(callback: () => void): () => void;
}
