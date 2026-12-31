import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { env, platform } from 'node:process';

const UNIT = 'bench-fleet-digest';
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const systemctl = (...args) => execFileSync('systemctl', ['--user', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export function units({ time, command, path }) {
  const escaped = (value) => value.replaceAll('%', '%%');
  return {
    service: `[Unit]\nDescription=Daily digest of the Claude Code session fleet\n\n[Service]\nType=oneshot\nEnvironment="PATH=${escaped(path)}"\nExecStart="${escaped(command)}" digest --deliver\n`,
    timer: `[Unit]\nDescription=Daily digest of the Claude Code session fleet\n\n[Timer]\nOnCalendar=*-*-* ${time}:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n`,
  };
}

export function schedule(time) {
  if (platform !== 'linux') throw new Error('schedule uses systemd user timers, which only Linux has');
  const folder = join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'systemd', 'user');
  if (time === 'off') {
    try { systemctl('disable', '--now', `${UNIT}.timer`); } catch { return { digest: 'was not scheduled' }; }
    for (const kind of ['service', 'timer']) rmSync(join(folder, `${UNIT}.${kind}`), { force: true });
    systemctl('daemon-reload');
    return { digest: 'off' };
  }
  if (!TIME.test(time ?? '')) throw new Error('usage: bench-fleet schedule <HH:MM|off>');
  const files = units({ time, command: join(homedir(), '.local', 'bin', 'bench-fleet'), path: env.PATH });
  mkdirSync(folder, { recursive: true });
  for (const [kind, text] of Object.entries(files)) writeFileSync(join(folder, `${UNIT}.${kind}`), text);
  systemctl('daemon-reload');
  systemctl('enable', '--now', `${UNIT}.timer`);
  return { digest: `every day at ${time}`, next: systemctl('show', `${UNIT}.timer`, '-p', 'NextElapseUSecRealtime', '--value').trim() };
}
