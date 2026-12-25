# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Password Vault: a local, single-user, encrypted password manager for Windows (Electron, React, TypeScript). User-facing behaviour is described in `README.md`.

## Commands

```
npm start                # typecheck, build, launch
npm test                 # node:test, runs the .ts files directly
node --test --test-name-pattern="folders" test/vault.test.ts   # single test
npm run typecheck
npm run package          # portable .exe in release/
```

There is no linter, dev server or hot reload, and no UI tests in the repo.

`npm run package` fails with `EBUSY` while the app is running from `release/win-unpacked`. The running app may hold the user's unsaved edits, so don't kill it. Build elsewhere with `npx electron-builder --win portable --config.directories.output=<dir>` (after `npm run build`), or ask the user to close it.

To run the app without touching the user's real vault, pass `--user-data-dir=<temp dir>`.

## Architecture

- `src/main/` is the only code with filesystem, crypto and clipboard access. `vault.ts` is deliberately free of Electron imports so tests can load it in plain Node.
- `src/renderer/` is sandboxed React. It reaches the main process only through `window.vault`.
- `src/shared/types.ts` defines `VaultApi`, the contract between them. A new operation touches `types.ts`, `preload.ts`, an `ipcMain` handler in `main.ts`, and usually a `Vault` method. A new entry field also needs `Vault.save`, `EntryForm.tsx` and `BLANK` in `VaultScreen.tsx`.

Vite builds the renderer; esbuild bundles main and preload to CommonJS (`.cjs`) because the sandboxed preload requires it. Imports use explicit `.ts`/`.tsx` extensions so Node can run tests without a build.

## Invariants

- **Existing vault files must keep opening.** `readContents` in `vault.ts` upgrades the older payload (a bare entry array, no `folder`). Extend it when the data shape changes.
- The file header (format, version, KDF settings) is authenticated as GCM additional data, and `open` accepts only the exact KDF settings in `KDF`. Changing either breaks existing vaults unless the old values are still handled.
- `changePassword` also overwrites `.bak`, so the old password stops opening it.
- All mutations go through `#write`, which replaces the file through a temp file, keeps a `.bak`, and updates in-memory state only after the write succeeds.
- Entry lists sent to the renderer omit passwords; a password crosses over only for the entry being opened. Copying happens in the main process.
- Folders are `/`-separated strings, not objects. The folder list is the explicit (possibly empty) folders plus every entry's folder and all their parents. Deleting a folder never deletes entries.
- The app makes no network requests, and the CSP in `index.html` (`default-src 'none'`) enforces that for the renderer. Inline scripts and styles are blocked by it.
- In Electron 45, `clipboard.readText`/`writeText` return promises.
- Don't use `window.prompt` (unsupported in Electron); use an in-app dialog such as `FolderDialog.tsx`.
