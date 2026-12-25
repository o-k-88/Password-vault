import { contextBridge, ipcRenderer } from 'electron';
import type { VaultApi } from '../shared/types.ts';

const invoke = async (channel: string, ...args: unknown[]): Promise<any> => {
  try {
    return await ipcRenderer.invoke(channel, ...args);
  } catch (error) {
    // Strip Electron's "Error invoking remote method" prefix.
    throw new Error(String((error as Error).message).replace(/^.*?Error: /, ''));
  }
};

const api: VaultApi = {
  status: () => invoke('status'),
  create: (password) => invoke('create', password),
  unlock: (password) => invoke('unlock', password),
  lock: () => invoke('lock'),
  chooseExisting: () => invoke('chooseExisting'),
  chooseNew: () => invoke('chooseNew'),
  saveCopy: () => invoke('saveCopy'),
  list: () => invoke('list'),
  get: (id) => invoke('get', id),
  save: (entry) => invoke('save', entry),
  remove: (id) => invoke('remove', id),
  copy: (id, field) => invoke('copy', id, field),
  generatePassword: () => invoke('generatePassword'),
  folders: () => invoke('folders'),
  createFolder: (path) => invoke('createFolder', path),
  renameFolder: (from, to) => invoke('renameFolder', from, to),
  removeFolder: (path) => invoke('removeFolder', path),
  changePassword: (current, next) => invoke('changePassword', current, next),
  setUnsaved: (unsaved) => ipcRenderer.send('unsaved', unsaved),
  touch: () => ipcRenderer.send('touch'),
  onLocked: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('locked', listener);
    return () => ipcRenderer.removeListener('locked', listener);
  },
};

contextBridge.exposeInMainWorld('vault', api);
