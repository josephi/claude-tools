#!/usr/bin/env node
// Writes ~/.local/bin/bench-fleet, which runs the newest installed bench, so the path never holds a version.
// Until a bench with the fleet is installed, it runs the checkout this script was started from.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { argv, exit, stdout } from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MARK = 'Managed by the bench plugin';

export const launcherSource = (checkout) => `#!/usr/bin/env node
// ${MARK}. Run skills/fleet/scripts/install-cli.mjs to refresh.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FLEET = join('skills', 'fleet', 'scripts', 'fleet.mjs');
const cache = join(process.env.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), '.claude'), 'plugins', 'cache');
const list = (dir) => { try { return readdirSync(dir); } catch { return []; } };
const installed = list(cache)
  .flatMap((market) => list(join(cache, market, 'bench')).map((version) => ({ version, file: join(cache, market, 'bench', version, FLEET) })))
  .filter(({ file }) => existsSync(file))
  .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0];
const file = installed?.file ?? join(${JSON.stringify(checkout)}, FLEET);
if (!existsSync(file)) {
  console.error('bench-fleet: the bench plugin is not installed');
  process.exit(1);
}
const { main } = await import(pathToFileURL(file).href);
main().then(
  (result) => process.stdout.write(\`\${typeof result === 'string' ? result : JSON.stringify(result, null, 2)}\\n\`),
  (error) => { console.error(\`bench-fleet: \${String(error.stderr || error.message).trim()}\`); process.exitCode = 1; },
);
`;

export function install(target = join(homedir(), '.local', 'bin', 'bench-fleet'), checkout = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')) {
  if (existsSync(target) && !readFileSync(target, 'utf8').includes(MARK)) throw new Error(`${target} exists and is not bench's. Move it away first.`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, launcherSource(checkout));
  chmodSync(target, 0o755);
  return target;
}

if (import.meta.url === pathToFileURL(argv[1] ?? '').href) {
  try { stdout.write(`${install()}\n`); } catch (error) { console.error(error.message); exit(1); }
}
