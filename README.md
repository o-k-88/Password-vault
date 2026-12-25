# Password Vault

A local, encrypted password manager for Windows.

## Run

- Packaged app: `release\Password Vault 1.0.0.exe`
- From source: `npm install`, then `npm start`
- Tests: `npm test`
- Rebuild the `.exe`: `npm run package`

## Your data

- Default file: `%APPDATA%\Password Vault\passwords.vault` (not synced by OneDrive).
- The previous version is kept beside it as `passwords.vault.bak`.
- There is no way to recover a forgotten master password.

## Moving to another computer

1. Unlock, click **Save a copy…** and save to a USB stick.
2. Copy the `.exe` as well.
3. On the other computer, copy the vault file to its disk, start the app and click **Open another vault…**.

Each copy is independent: changes are not merged between computers.

## Master password and unsaved edits

- **Change master password…** re-encrypts the vault and its `.bak`. Copies saved earlier still open with the old password.
- Closing the window with unsaved edits asks first. Auto-lock still discards them.

## Security

- AES-256-GCM, with the key derived from your master password by scrypt.
- Locks after 5 minutes without activity in the app, and when Windows locks or sleeps. Unsaved edits are lost.
- A copied password is cleared from the clipboard after 30 seconds. Windows clipboard history (Win+V), if turned on, still keeps it.
- Nothing protects against malware already running on your computer.

## Folders

- **+ New folder** creates a folder; use `/` for nesting, e.g. `emails/work`.
- Select a folder to rename or delete it, or to add entries straight into it.
- Deleting a folder keeps its contents and moves them up one level.
