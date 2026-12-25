import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Entry, EntryInput, EntrySummary } from '../shared/types.ts';

const FORMAT = 'password-vault';
const VERSION = 1;
const KDF = { name: 'scrypt', N: 2 ** 17, r: 8, p: 1 } as const;
export const MIN_MASTER_LENGTH = 10;

interface Header {
  format: string;
  version: number;
  kdf: { name: string; N: number; r: number; p: number; salt: string };
}
interface VaultFile extends Header {
  iv: string;
  tag: string;
  data: string;
}

interface Contents {
  entries: Entry[];
  folders: string[];
}

export function cleanFolder(path: string): string {
  return path.split('/').map((part) => part.trim()).filter(Boolean).join('/');
}

/** A folder and all of its parents: "a/b" gives "a" and "a/b". */
const withParents = (path: string) => path.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'));

// Files written before folders existed hold a plain array of entries.
function readContents(json: Entry[] | Contents): Contents {
  const { entries, folders } = Array.isArray(json) ? { entries: json, folders: [] } : json;
  return { entries: entries.map((e) => ({ ...e, folder: e.folder ?? '' })), folders };
}

function checkStrength(password: string): void {
  if (password.length < MIN_MASTER_LENGTH) {
    throw new Error(`Master password must be at least ${MIN_MASTER_LENGTH} characters.`);
  }
}

const newHeader = (): Header => ({
  format: FORMAT,
  version: VERSION,
  kdf: { ...KDF, salt: randomBytes(16).toString('base64') },
});

function deriveKey(password: string, kdf: Header['kdf']): Promise<Buffer> {
  const { N, r, p } = kdf;
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFKC'),
      Buffer.from(kdf.salt, 'base64'),
      32,
      { N, r, p, maxmem: 256 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

// The header is authenticated too, so tampering with it is detected.
const aad = ({ format, version, kdf }: Header) => Buffer.from(JSON.stringify({ format, version, kdf }));

export class Vault {
  readonly path: string;
  #key: Buffer;
  #header: Header;
  #entries: Entry[];
  #folders: string[];
  #closed = false;

  private constructor(path: string, key: Buffer, header: Header, { entries, folders }: Contents) {
    this.path = path;
    this.#key = key;
    this.#header = header;
    this.#entries = entries;
    this.#folders = folders;
  }

  static async create(path: string, password: string): Promise<Vault> {
    checkStrength(password);
    if (existsSync(path)) throw new Error('A vault already exists at this location.');
    const header = newHeader();
    const vault = new Vault(path, await deriveKey(password, header.kdf), header, { entries: [], folders: [] });
    vault.#write([]);
    return vault;
  }

  static async open(path: string, password: string): Promise<Vault> {
    let file: VaultFile;
    try {
      file = JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      throw new Error('Could not read the vault file.');
    }
    if (file?.format !== FORMAT || file.version !== VERSION) {
      throw new Error('This is not a supported vault file.');
    }
    const { format, version, kdf } = file;
    // Only accept the settings this app writes, so a doctored file cannot demand huge memory.
    if (kdf?.name !== KDF.name || kdf.N !== KDF.N || kdf.r !== KDF.r || kdf.p !== KDF.p) {
      throw new Error('This vault uses unsupported encryption settings.');
    }
    const key = await deriveKey(password, kdf);
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(file.iv, 'base64'), { authTagLength: 16 });
      decipher.setAAD(aad(file));
      decipher.setAuthTag(Buffer.from(file.tag, 'base64'));
      const plain = Buffer.concat([decipher.update(Buffer.from(file.data, 'base64')), decipher.final()]);
      return new Vault(path, key, { format, version, kdf }, readContents(JSON.parse(plain.toString('utf8'))));
    } catch {
      throw new Error('Wrong master password, or the file is damaged.');
    }
  }

  list(): EntrySummary[] {
    return this.#entries
      .map(({ password: _, ...summary }) => summary)
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  get(id: string): Entry {
    const entry = this.#entries.find((e) => e.id === id);
    if (!entry) throw new Error('Entry not found.');
    return { ...entry };
  }

  save(input: EntryInput): Entry {
    const title = input.title.trim();
    if (!title) throw new Error('Title is required.');
    if (input.id) this.get(input.id);
    const entry: Entry = {
      id: input.id ?? randomUUID(),
      title,
      username: input.username,
      password: input.password,
      url: input.url.trim(),
      description: input.description,
      folder: cleanFolder(input.folder),
      updatedAt: new Date().toISOString(),
    };
    this.#write([...this.#entries.filter((e) => e.id !== entry.id), entry]);
    return { ...entry };
  }

  remove(id: string): void {
    this.get(id);
    this.#write(this.#entries.filter((e) => e.id !== id));
  }

  /** Every folder, including empty ones and parents. */
  folders(): string[] {
    const used = [...this.#folders, ...this.#entries.map((e) => e.folder)].filter(Boolean);
    return [...new Set(used.flatMap(withParents))].sort((a, b) => a.localeCompare(b));
  }

  createFolder(path: string): string {
    const folder = cleanFolder(path);
    if (!folder) throw new Error('Folder name is required.');
    if (this.folders().includes(folder)) throw new Error('That folder already exists.');
    this.#write(this.#entries, [...this.#folders, folder]);
    return folder;
  }

  renameFolder(from: string, to: string): string {
    const target = cleanFolder(to);
    const all = this.folders();
    if (!all.includes(from)) throw new Error('Folder not found.');
    if (!target) throw new Error('Folder name is required.');
    if (target === from) return target;
    if (target.startsWith(`${from}/`)) throw new Error('A folder cannot be moved inside itself.');
    if (all.includes(target)) throw new Error('That folder already exists.');
    const move = (f: string) => (f === from || f.startsWith(`${from}/`) ? target + f.slice(from.length) : f);
    this.#write(
      this.#entries.map((e) => ({ ...e, folder: move(e.folder) })),
      all.map(move),
    );
    return target;
  }

  /** Removes only the folder: whatever is inside moves up one level. */
  removeFolder(path: string): void {
    const all = this.folders();
    if (!all.includes(path)) throw new Error('Folder not found.');
    const parent = path.split('/').slice(0, -1).join('/');
    const lift = (f: string) => {
      if (f === path) return parent;
      if (!f.startsWith(`${path}/`)) return f;
      return cleanFolder(`${parent}/${f.slice(path.length + 1)}`);
    };
    this.#write(
      this.#entries.map((e) => ({ ...e, folder: lift(e.folder) })),
      [...new Set(all.filter((f) => f !== path).map(lift).filter(Boolean))],
    );
  }

  /** Re-encrypts the vault under a new password and a new salt. */
  async changePassword(current: string, next: string): Promise<void> {
    const matches = timingSafeEqual(await deriveKey(current, this.#header.kdf), this.#key);
    if (!matches) throw new Error('The current password is wrong.');
    checkStrength(next);
    if (next === current) throw new Error('The new password must be different.');
    const header = newHeader();
    const key = await deriveKey(next, header.kdf);
    // The vault may have auto-locked while the key was being derived.
    if (this.#closed) throw new Error('The vault is locked.');
    this.#write(this.#entries, this.#folders, header, key);
    // The backup would otherwise still open with the old password.
    copyFileSync(this.path, `${this.path}.bak`);
  }

  /** Writes the current (encrypted) file to another place. */
  copyTo(target: string): void {
    copyFileSync(this.path, target);
  }

  close(): void {
    this.#closed = true;
    this.#key.fill(0);
    this.#entries = [];
    this.#folders = [];
  }

  #write(entries: Entry[], folders: string[] = this.#folders, header = this.#header, key = this.#key): void {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    cipher.setAAD(aad(header));
    const data = Buffer.concat([cipher.update(JSON.stringify({ entries, folders }), 'utf8'), cipher.final()]);
    const file: VaultFile = {
      ...header,
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: data.toString('base64'),
    };
    // Write beside the vault, then swap, so a crash never leaves a half-written file.
    const temp = `${this.path}.tmp`;
    writeFileSync(temp, JSON.stringify(file), { flush: true });
    if (existsSync(this.path)) copyFileSync(this.path, `${this.path}.bak`);
    renameSync(temp, this.path);
    this.#entries = entries;
    this.#folders = folders;
    this.#header = header;
    this.#key = key;
  }
}
