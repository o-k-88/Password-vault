import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { generatePassword } from '../src/main/password.ts';
import { Vault } from '../src/main/vault.ts';

const dir = mkdtempSync(join(tmpdir(), 'vault-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const master = 'correct horse battery';
const sample = { title: 'Gmail', username: 'me@example.com', password: 's3cret-value', url: '', description: 'mail', folder: '' };

test('add, edit and remove survive reopening', async () => {
  const path = join(dir, 'a.vault');
  const vault = await Vault.create(path, master);
  const added = vault.save(sample);
  assert.equal((await Vault.open(path, master)).get(added.id).password, 's3cret-value');

  vault.save({ ...added, password: 'changed' });
  const reopened = await Vault.open(path, master);
  assert.equal(reopened.get(added.id).password, 'changed');
  assert.equal(reopened.list().length, 1);
  assert.ok(!('password' in reopened.list()[0]));

  reopened.remove(added.id);
  assert.deepEqual((await Vault.open(path, master)).list(), []);
});

test('the file holds no readable data and a copy opens elsewhere', async () => {
  const path = join(dir, 'b.vault');
  const vault = await Vault.create(path, master);
  vault.save(sample);
  const raw = readFileSync(path, 'utf8');
  for (const value of ['Gmail', 'me@example.com', 's3cret-value', master]) assert.ok(!raw.includes(value));
  vault.copyTo(join(dir, 'copy.vault'));
  assert.equal((await Vault.open(join(dir, 'copy.vault'), master)).list().length, 1);
});

test('rejects a wrong password, tampering, weak passwords and overwriting', async () => {
  const path = join(dir, 'c.vault');
  await Vault.create(path, master);
  await assert.rejects(Vault.open(path, 'not the password'), /Wrong master password/);
  await assert.rejects(Vault.create(path, master), /already exists/);
  await assert.rejects(Vault.create(join(dir, 'd.vault'), 'short'), /at least/);

  const file = JSON.parse(readFileSync(path, 'utf8'));
  const data = Buffer.from(file.data, 'base64');
  data[0] ^= 1;
  writeFileSync(path, JSON.stringify({ ...file, data: data.toString('base64') }));
  await assert.rejects(Vault.open(path, master), /damaged/);
});

test('generated passwords mix character types', () => {
  const password = generatePassword();
  assert.equal(password.length, 20);
  for (const kind of [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/]) assert.match(password, kind);
});

test('folders can be nested, renamed and deleted without losing entries', async () => {
  const path = join(dir, 'f.vault');
  const vault = await Vault.create(path, master);
  assert.equal(vault.createFolder(' emails / test@gmail.com '), 'emails/test@gmail.com');
  const { id } = vault.save({ ...sample, folder: 'emails/test@gmail.com' });
  assert.deepEqual(vault.folders(), ['emails', 'emails/test@gmail.com']);
  assert.throws(() => vault.createFolder('emails'), /already exists/);
  assert.throws(() => vault.renameFolder('emails', 'emails/x'), /inside itself/);

  vault.renameFolder('emails', 'mail');
  assert.equal(vault.get(id).folder, 'mail/test@gmail.com');
  vault.removeFolder('mail');

  const reopened = await Vault.open(path, master);
  assert.equal(reopened.get(id).folder, 'test@gmail.com');
  assert.deepEqual(reopened.folders(), ['test@gmail.com']);
});

test('changing the master password keeps the data and retires the old password', async () => {
  const path = join(dir, 'p.vault');
  const vault = await Vault.create(path, master);
  const { id } = vault.save(sample);
  const next = 'another long passphrase';

  await assert.rejects(vault.changePassword('wrong password!', next), /current password is wrong/);
  await assert.rejects(vault.changePassword(master, 'short'), /at least/);
  await assert.rejects(vault.changePassword(master, master), /different/);
  await vault.changePassword(master, next);
  vault.save({ ...sample, title: 'After' });

  for (const file of [path, `${path}.bak`]) {
    await assert.rejects(Vault.open(file, master), /Wrong master password/);
    assert.equal((await Vault.open(file, next)).get(id).password, sample.password);
  }
});
