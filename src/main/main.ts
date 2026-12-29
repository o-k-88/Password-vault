import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, powerMonitor } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import type { EntryInput, VaultStatus } from '../shared/types.ts';
import { generatePassword } from './password.ts';
import { Vault } from './vault.ts';

const IDLE_LOCK_MS = 5 * 60 * 1000;
const CLIPBOARD_CLEAR_MS = 30 * 1000;
const FILTERS = [{ name: 'Password vault', extensions: ['vault'] }];

let window: BrowserWindow | null = null;
let vault: Vault | null = null;
let vaultPath = '';
let lastActivity = Date.now();
let copied: string | null = null;
let unsaved = false;
let clipboardTimer: NodeJS.Timeout | undefined;

const settingsFile = () => join(app.getPath('userData'), 'settings.json');

function loadVaultPath(): string {
  try {
    const saved = JSON.parse(readFileSync(settingsFile(), 'utf8')).vaultPath;
    if (typeof saved === 'string') return saved;
  } catch {
    // First run: no settings yet.
  }
  return join(app.getPath('userData'), 'passwords.vault');
}

function setVaultPath(path: string): void {
  lock();
  vaultPath = path;
  mkdirSync(dirname(settingsFile()), { recursive: true });
  writeFileSync(settingsFile(), JSON.stringify({ vaultPath: path }));
}

function isInOneDrive(path: string): boolean {
  const roots = [process.env.OneDrive, process.env.OneDriveCommercial, process.env.OneDriveConsumer];
  const target = resolve(path).toLowerCase();
  return (
    roots.some((root) => root && target.startsWith(resolve(root).toLowerCase() + sep)) ||
    /[\\/]onedrive( - [^\\/]+)?[\\/]/.test(target)
  );
}

async function clearClipboard(): Promise<void> {
  clearTimeout(clipboardTimer);
  const secret = copied;
  copied = null;
  // Leave the clipboard alone if something else has been copied since.
  if (secret !== null && (await clipboard.readText()) === secret) clipboard.clear();
}

function lock(): void {
  if (!vault) return;
  vault.close();
  vault = null;
  unsaved = false;
  window?.webContents.send('locked');
}

function unlocked(): Vault {
  if (!vault) throw new Error('The vault is locked.');
  lastActivity = Date.now();
  return vault;
}

async function chooseSavePath(title: string): Promise<string | null> {
  const result = await dialog.showSaveDialog(window!, { title, defaultPath: 'passwords.vault', filters: FILTERS });
  return result.canceled || !result.filePath ? null : result.filePath;
}

function registerHandlers(): void {
  ipcMain.handle('status', (): VaultStatus => ({
    path: vaultPath,
    exists: existsSync(vaultPath),
    unlocked: vault !== null,
    inOneDrive: isInOneDrive(vaultPath),
  }));
  ipcMain.handle('create', async (_, password: string) => {
    mkdirSync(dirname(vaultPath), { recursive: true });
    vault = await Vault.create(vaultPath, password);
    lastActivity = Date.now();
  });
  ipcMain.handle('unlock', async (_, password: string) => {
    vault = await Vault.open(vaultPath, password);
    lastActivity = Date.now();
  });
  ipcMain.handle('lock', () => lock());
  ipcMain.handle('chooseExisting', async () => {
    const result = await dialog.showOpenDialog(window!, { properties: ['openFile'], filters: FILTERS });
    if (!result.canceled) setVaultPath(result.filePaths[0]);
  });
  ipcMain.handle('chooseNew', async () => {
    const path = await chooseSavePath('Create a new vault');
    if (!path) return;
    // Never overwrite an existing vault: selecting one just opens it.
    setVaultPath(path);
  });
  ipcMain.handle('saveCopy', async () => {
    unlocked();
    const path = await chooseSavePath('Save a copy of the vault');
    if (!path) return null;
    const current = unlocked();
    if (resolve(path).toLowerCase() === resolve(current.path).toLowerCase()) {
      throw new Error('Choose a different location from the current vault.');
    }
    current.copyTo(path);
    return path;
  });
  ipcMain.handle('list', () => unlocked().list());
  ipcMain.handle('get', (_, id: string) => unlocked().get(id));
  ipcMain.handle('save', (_, entry: EntryInput) => unlocked().save(entry));
  ipcMain.handle('remove', (_, id: string) => unlocked().remove(id));
  ipcMain.handle('copy', async (_, id: string, field: 'username' | 'password') => {
    const entry = unlocked().get(id);
    const text = field === 'password' ? entry.password : entry.username;
    await clearClipboard();
    await clipboard.writeText(text);
    if (field === 'password') {
      copied = text;
      clipboardTimer = setTimeout(clearClipboard, CLIPBOARD_CLEAR_MS);
    }
  });
  ipcMain.handle('folders', () => unlocked().folders());
  ipcMain.handle('createFolder', (_, path: string) => unlocked().createFolder(path));
  ipcMain.handle('renameFolder', (_, from: string, to: string) => unlocked().renameFolder(from, to));
  ipcMain.handle('removeFolder', (_, path: string) => unlocked().removeFolder(path));
  ipcMain.handle('generatePassword', () => generatePassword());
  ipcMain.handle('changePassword', (_, current: string, next: string) => unlocked().changePassword(current, next));
  ipcMain.on('unsaved', (_, value: boolean) => {
    unsaved = value;
  });
  ipcMain.on('touch', () => {
    lastActivity = Date.now();
  });
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 900,
    height: 720,
    minWidth: 640,
    minHeight: 480,
    title: `Password Vault ${app.getVersion()}`,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('close', (event) => {
    if (!unsaved) return;
    const choice = dialog.showMessageBoxSync(window!, {
      type: 'warning',
      message: 'You have unsaved changes.',
      detail: 'Closing now will discard them.',
      buttons: ['Keep editing', 'Discard and close'],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 0) event.preventDefault();
  });
  window.on('closed', () => {
    window = null;
  });
  // Keep the version in the title bar instead of the page's own title.
  window.on('page-title-updated', (event) => event.preventDefault());
  void window.loadFile(join(__dirname, 'renderer', 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  void app.whenReady().then(() => {
    vaultPath = loadVaultPath();
    // Keep the standard editing shortcuts, drop the rest of the default menu.
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }]));
    registerHandlers();
    createWindow();
    powerMonitor.on('lock-screen', lock);
    powerMonitor.on('suspend', lock);
    setInterval(() => {
      if (Date.now() - lastActivity > IDLE_LOCK_MS) lock();
    }, 5000);
  });
  // Hold the quit until a copied password has been wiped.
  app.on('will-quit', (event) => {
    if (copied === null) return;
    event.preventDefault();
    void clearClipboard().finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}
