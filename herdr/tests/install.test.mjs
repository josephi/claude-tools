#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bindKeys, install, plan, shippedFiles, uninstall } from '../install.mjs';
import { finish, step } from './harness.mjs';

const home = mkdtempSync(join(tmpdir(), 'bench-herdr-'));
const at = (path) => join(home, path);
mkdirSync(at('data/pets'), { recursive: true });
mkdirSync(at('themes'));
writeFileSync(at('data/pets/collection.json'), '{"v":1,"pets":[]}');
writeFileSync(at('themes/bench-neon.json'), 'mine');
writeFileSync(at('themes/other.json'), 'other');

await step('installs every file and keeps what it replaced', () => {
  const { write, backups } = install(home, { stamp: 'first' });
  assert.equal(write.length, shippedFiles().length);
  assert.equal(readFileSync(join(backups, 'themes/bench-neon.json'), 'utf8'), 'mine');
});

await step('a second install changes nothing', () => {
  assert.deepEqual(install(home, { stamp: 'second' }), { write: [], remove: [], backups: null });
});

await step('a file no longer shipped is removed on update', () => {
  const manifest = JSON.parse(readFileSync(at('bench-herdr.json'), 'utf8'));
  mkdirSync(at('mods/bench-old'));
  writeFileSync(at('mods/bench-old/main.js'), '');
  writeFileSync(at('bench-herdr.json'), JSON.stringify({ files: [...manifest.files, 'mods/bench-old/main.js'] }));
  assert.deepEqual(plan(home).remove, ['mods/bench-old/main.js']);
  install(home, { stamp: 'third' });
  assert.equal(existsSync(at('mods/bench-old')), false);
});

await step('a shortcut already in use is left alone', () => {
  writeFileSync(at('keys.json'), JSON.stringify({ global: { 'ctrl-shift-r': 'tab.new' } }));
  const bound = bindKeys(home);
  assert.equal('ctrl-shift-r' in bound, false);
  assert.equal(JSON.parse(readFileSync(at('keys.json'), 'utf8')).global['ctrl-shift-r'], 'tab.new');
  assert.deepEqual(bindKeys(home), {});
});

await step('uninstall removes only what was installed', () => {
  writeFileSync(at('mods/bench-side/jsconfig.json'), '{}');
  mkdirSync(at('layouts'), { recursive: true });
  writeFileSync(at('layouts/mine.json'), JSON.stringify({ id: 'root', link_handlers: ['other', 'bench-gh'] }));
  uninstall(home);
  assert.deepEqual(JSON.parse(readFileSync(at('layouts/mine.json'), 'utf8')), { id: 'root', link_handlers: ['other'] });
  assert.equal(existsSync(at('mods')), false);
  assert.deepEqual(readdirSync(at('themes')), ['other.json']);
  assert.equal(readFileSync(at('data/pets/collection.json'), 'utf8'), '{"v":1,"pets":[]}');
});

rmSync(home, { recursive: true, force: true });
finish();
