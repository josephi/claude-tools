#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { argv, env, exit, platform } from 'node:process';

const SOURCE = dirname(fileURLToPath(import.meta.url));
const SHIPPED = ['themes', 'layouts', 'mods'];
const LAYOUT = 'bench-neon';
const FALLBACK_LAYOUT = 'main';
const MANIFEST = 'bench-herdr.json';
const KEY_SECTION = `layout:${LAYOUT}`;
const RELOAD_MS = 2000;
const KEYS = {
  'ctrl-shift-r': 'bench-side.review',
  'ctrl-shift-i': 'layout.toggle:inbox',
  'ctrl-shift-j': 'bench-inbox.next',
};

const USAGE = `Usage: node herdr/install.mjs [options]

Copies the ${LAYOUT} theme, layout and mods into the Herdr app's folder.

  --dry-run     show what would change, change nothing
  --switch      show the layout when done
  --keys        also bind free shortcuts, only while ${LAYOUT} shows
                (Herdr then stops adding new default shortcuts to keys.json)
  --uninstall   remove what this installed; pets and settings stay
  --help`;

export function appHome() {
  if (env.HERDR_APP_HOME) return resolve(env.HERDR_APP_HOME);
  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'herdr-app');
}

function filesUnder(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

const WRITTEN_BY_HERDR = /(^|[\\/])(jsconfig\.json|[\w-]+\.d\.ts)$/;

export const shippedFiles = () => SHIPPED.flatMap((folder) => filesUnder(join(SOURCE, folder)))
  .filter((path) => !WRITTEN_BY_HERDR.test(path)).map((path) => relative(SOURCE, path)).sort();

const sameContent = (a, b) => existsSync(b) && readFileSync(a).equals(readFileSync(b));

function readJson(path, fallback) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
}

export function freeKeys(config, wanted = KEYS) {
  const taken = new Set(['global', 'terminal', KEY_SECTION].flatMap((section) => Object.keys(config[section] ?? {})));
  return Object.fromEntries(Object.entries(wanted).filter(([key]) => !taken.has(key)));
}

export function plan(home) {
  const files = shippedFiles();
  const installed = readJson(join(home, MANIFEST), { files: [] }).files;
  return {
    files,
    write: files.filter((file) => !sameContent(join(SOURCE, file), join(home, file))),
    remove: installed.filter((file) => !files.includes(file) && existsSync(join(home, file))),
  };
}

function backUp(home, file, folder) {
  if (!existsSync(join(home, file))) return;
  mkdirSync(dirname(join(folder, file)), { recursive: true });
  cpSync(join(home, file), join(folder, file));
}

function removeEmptyParents(home, file) {
  for (let folder = dirname(join(home, file)); folder !== home && folder.startsWith(home); folder = dirname(folder)) {
    if (!existsSync(folder)) continue;
    if (readdirSync(folder).length) return;
    rmdirSync(folder);
  }
}

export function install(home, { stamp = new Date().toISOString().replace(/[:.]/g, '-') } = {}) {
  const { files, write, remove } = plan(home);
  const backups = join(home, 'backups', `bench-${stamp}`);
  for (const file of [...write, ...remove]) backUp(home, file, backups);
  for (const file of write) {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    cpSync(join(SOURCE, file), join(home, file));
  }
  for (const file of remove) { rmSync(join(home, file)); removeEmptyParents(home, file); }
  writeFileSync(join(home, MANIFEST), `${JSON.stringify({ files }, null, 2)}\n`);
  return { write, remove, backups: existsSync(backups) ? backups : null };
}

function forgetLinkHandlers(home, mods) {
  const folder = join(home, 'layouts');
  if (!existsSync(folder)) return;
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.json'))) {
    const layout = readJson(join(folder, name), {});
    const kept = layout.link_handlers?.filter((mod) => !mods.has(`mods/${mod}`));
    if (!kept || kept.length === layout.link_handlers.length) continue;
    layout.link_handlers = kept;
    writeFileSync(join(folder, name), `${JSON.stringify(layout, null, 2)}\n`);
  }
}

export function uninstall(home) {
  const { files } = readJson(join(home, MANIFEST), { files: [] });
  for (const file of files) rmSync(join(home, file), { force: true });
  const mods = new Set(files.filter((file) => file.startsWith('mods/')).map((file) => file.split('/').slice(0, 2).join('/')));
  for (const mod of mods) {
    const folder = join(home, mod);
    if (existsSync(folder)) for (const path of filesUnder(folder)) if (WRITTEN_BY_HERDR.test(path)) rmSync(path);
  }
  for (const file of files) removeEmptyParents(home, file);
  forgetLinkHandlers(home, mods);
  rmSync(join(home, MANIFEST), { force: true });
  return files;
}

export function bindKeys(home) {
  const path = join(home, 'keys.json');
  const config = readJson(path, {});
  const free = freeKeys(config);
  if (Object.keys(free).length) writeFileSync(path, `${JSON.stringify({ ...config, [KEY_SECTION]: { ...config[KEY_SECTION], ...free } }, null, 2)}\n`);
  return free;
}

function unbindKeys(home) {
  const path = join(home, 'keys.json');
  const config = readJson(path, {});
  if (!config[KEY_SECTION]) return;
  for (const [key, action] of Object.entries(KEYS)) if (config[KEY_SECTION][key] === action) delete config[KEY_SECTION][key];
  if (!Object.keys(config[KEY_SECTION]).length) delete config[KEY_SECTION];
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
}

const herdr = (...args) => spawnSync('herdr-app', args, { encoding: 'utf8', shell: platform === 'win32' });

function checkMods(home) {
  const mods = readdirSync(join(SOURCE, 'mods'));
  return mods.map((mod) => ({ mod, result: herdr('check', join(home, 'mods', mod)) }))
    .filter(({ result }) => result.status !== 0)
    .map(({ mod, result }) => `${mod}: ${(result.stderr || result.stdout || result.error?.message || '').trim()}`);
}

function windowProblems() {
  spawnSync(process.execPath, ['-e', `setTimeout(() => {}, ${RELOAD_MS})`]);
  const { status, stdout } = herdr('status');
  return status === 0 ? JSON.parse(stdout).errors.filter((error) => error.includes('bench-')) : [];
}

function main() {
  const flags = new Set(argv.slice(2));
  const unknown = [...flags].filter((flag) => !['--dry-run', '--switch', '--keys', '--uninstall', '--help'].includes(flag));
  if (flags.has('--help') || unknown.length) {
    console.log(unknown.length ? `Unknown option: ${unknown.join(' ')}\n\n${USAGE}` : USAGE);
    exit(unknown.length ? 2 : 0);
  }
  const home = appHome();
  if (!existsSync(home)) { console.error(`Herdr app folder not found: ${home}. Open the Herdr app once first.`); exit(1); }

  if (flags.has('--uninstall')) {
    const { files } = readJson(join(home, MANIFEST), { files: [] });
    if (flags.has('--dry-run')) { console.log(`Would remove ${files.length} files from ${home}`); return; }
    if (readJson(join(home, 'shared.json'), {}).layout === LAYOUT) herdr('do', 'layout.switch', '--name', FALLBACK_LAYOUT);
    uninstall(home);
    unbindKeys(home);
    console.log(`Removed ${files.length} files. Your pets, settings and other layouts are unchanged.`);
    return;
  }

  if (flags.has('--dry-run')) {
    const { write, remove } = plan(home);
    for (const file of write) console.log(`write   ${file}`);
    for (const file of remove) console.log(`remove  ${file}`);
    if (flags.has('--keys')) for (const [key, action] of Object.entries(freeKeys(readJson(join(home, 'keys.json'), {})))) console.log(`bind    ${key} to ${action}`);
    console.log(`${write.length} to write, ${remove.length} to remove`);
    return;
  }

  const { write, remove, backups } = install(home);
  console.log(`${write.length} files written, ${remove.length} removed${backups ? `. Earlier versions are in ${backups}` : ''}`);
  if (flags.has('--keys')) for (const [key, action] of Object.entries(bindKeys(home))) console.log(`${key} runs ${action}`);
  const broken = checkMods(home);
  if (broken.length) { console.error(`Herdr reports a problem:\n${broken.join('\n')}`); exit(1); }
  if (flags.has('--switch')) {
    const { status, stderr, stdout } = herdr('do', 'layout.switch', '--name', LAYOUT);
    const problems = status === 0 ? windowProblems() : [(stderr || stdout).trim()];
    if (problems.length) { console.error(`Installed, but Herdr reports a problem:\n${problems.join('\n')}`); exit(1); }
  } else console.log(`Press ctrl-shift-l in Herdr until you reach ${LAYOUT}.`);
}

if (resolve(argv[1] ?? '') === fileURLToPath(import.meta.url)) main();
