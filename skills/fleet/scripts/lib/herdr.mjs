import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { env } from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

const run = promisify(execFile);
const HC = 'herdr-core';

export async function hc(args, options = {}) {
  const { stdout } = await run(HC, args, { timeout: 15_000, maxBuffer: 8 * 1024 * 1024, ...options });
  return stdout;
}

export async function terminals() {
  let listed;
  try { listed = JSON.parse(await hc(['ls', '--json'])).terminals; } catch { return []; }
  const details = await Promise.all(listed.map((t) => hc(['get', t.address, '--json']).then(JSON.parse, () => null)));
  return details.filter(Boolean);
}

export async function closedAddresses() {
  try {
    const { terminals: all } = JSON.parse(await hc(['ls', '--all', '--json']));
    return new Set(all.filter((t) => t.state === 'finished' && t.reason === 'killed').map((t) => t.address));
  } catch { return new Set(); }
}

export const newSpaceId = () => `sp${randomBytes(16).toString('hex')}`;
export const newTabId = () => `tb${randomBytes(16).toString('hex')}`;

export function terminalName(text) {
  const clean = text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '');
  return clean.slice(0, 32).replace(/-+$/, '') || 'session';
}

export function startArgs({ name, cwd, labels, argv, keep = true }) {
  const flags = Object.entries(labels).filter(([, v]) => v).flatMap(([k, v]) => ['--label', `${k}=${v}`]);
  return ['run', '--bg', '--json', ...(keep ? ['--keep'] : []), '--no-parent', '--no-notify', '--name', name, '--cwd', cwd, ...flags, '--', ...argv];
}

export async function start(spec) {
  const taken = new Set((await terminals()).map((t) => t.name));
  let name = terminalName(spec.name);
  for (let i = 2; taken.has(name); i++) name = `${terminalName(spec.name).slice(0, 28)}-${i}`;
  const answer = JSON.parse(await hc(startArgs({ ...spec, name })));
  return answer.address ?? answer.terminal?.address ?? answer.terminal;
}

export const send = (address, text) => hc(['send', address, text]);
// With a sender, herdr-core wraps the text in an <hc from=...> tag, which a shell would read as a redirect.
export function typeInShell(address, line) {
  const { HC_TERMINAL_ID: _id, HC_SCOPE: _scope, ...anonymous } = env;
  return hc(['send', address, line], { env: anonymous });
}

export const label = (address, labels) => hc(['label', address, ...Object.entries(labels).map(([k, v]) => `${k}=${v ?? ''}`)]);

export async function nameSoon(command, args, tries = 8) {
  for (let i = 0; i < tries; i++) {
    try {
      await run('herdr-app', ['do', command, JSON.stringify(args)], { timeout: 10_000 });
      return true;
    } catch {
      await sleep(300);
    }
  }
  return false;
}
