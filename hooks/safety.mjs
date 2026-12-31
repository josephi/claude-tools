#!/usr/bin/env node
// PreToolUse safety for sessions that run without permission prompts. "deny" stops what nobody wants, "ask" puts one
// question to the owner, and everything else passes.
//
// In bypassPermissions mode "deny" always holds, but Claude Code 2.1.358 drops an "ask" when the same command also
// touches a protected path such as .git or ~/.claude. `holdable` turns those questions into denials.
//
// A hook that is killed at its timeout lets the command run, so the merge check answers "ask" at its own, earlier deadline.

import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, normalize, resolve } from 'node:path';
import { argv, env, exit, stdin, stdout } from 'node:process';
import { execFileSync } from 'node:child_process';
import { maskShellSyntax, shellTokens } from './lib/shell-command.mjs';
import { bashWriteTargets, commandSubstitutions } from './lib/bash-writes.mjs';
import { branchContext, isBaseBranch } from './lib/task-context.mjs';

const DEADLINE_MS = Number(env.BENCH_SAFETY_DEADLINE_MS) || 9000;
const HOME = homedir();
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '(']);
const WRAPPERS = {
  sudo: ['-u', '-g', '-h', '-p', '-C', '-T', '-U'], doas: ['-u', '-C'], env: ['-u', '-C', '-S'], timeout: ['-s', '-k', '--signal', '--kill-after'], nice: ['-n'], ionice: ['-c', '-n', '-p'],
  xargs: ['-I', '-n', '-P', '-L', '-d', '-a', '-s', '-E'], exec: ['-a'], command: [], builtin: [], time: ['-f', '-o'], nohup: [], setsid: [], stdbuf: ['-i', '-o', '-e'],
  npx: ['-p', '--package', '-c'], bunx: ['-p', '--package'], pnpx: ['-p', '--package'],
};
const PACKAGE_RUNNERS = { npm: ['exec', 'x'], pnpm: ['dlx', 'exec'], yarn: ['dlx', 'exec'], bun: ['x'] };
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish']);
const INTERPRETERS = new Set([...SHELLS, 'python', 'python3', 'node', 'perl', 'ruby']);
const FETCHERS = new Set(['curl', 'wget']);
const CREDENTIALS = /(\.ssh\/(?!known_hosts|config\b)|\.claude\/\.credentials|\.aws\/credentials|\.config\/gh\/hosts|\.config\/gcloud|\.gnupg\/|\.netrc)/;
const SYSTEM_FOLDER = /^\/(bin|boot|dev|etc|home|lib|lib64|opt|proc|root|sbin|srv|sys|usr|var|Users|Applications|System|Library)?\/?$/;

const deny = (reason) => ({ decision: 'deny', reason });
const ask = (reason) => ({ decision: 'ask', reason });

function simpleCommands(command) {
  const commands = [];
  let words = [];
  let feeds = false;
  let redirect = false;
  const close = (separator) => {
    if (words.length) commands.push({ words, fedByPipe: feeds });
    feeds = separator === '|' || separator === '|&';
    words = [];
  };
  for (const token of shellTokens(maskShellSyntax(command), command)) {
    if (token.type === 'sep') close(token.value);
    else if (token.type === 'op') redirect = true;
    else if (redirect) redirect = false;
    else words.push(token.value);
  }
  close('');
  return commands;
}

const skipFlags = (words, valued) => {
  let rest = words;
  while (rest[0]?.startsWith('-')) rest = rest.slice(valued.includes(rest[0]) ? 2 : 1);
  return rest;
};

function unwrap(words) {
  let rest = words;
  for (;;) {
    const name = basename(rest[0] ?? '');
    if (!name) return [];
    if (KEYWORDS.has(rest[0]) || /^[A-Za-z_]\w*=/.test(rest[0])) rest = rest.slice(1);
    else if (Object.hasOwn(WRAPPERS, name)) {
      rest = skipFlags(rest.slice(1), WRAPPERS[name]);
      if (name === 'timeout') rest = rest.slice(1);
    } else if (PACKAGE_RUNNERS[name]?.includes(rest[1])) rest = skipFlags(rest.slice(2), []);
    else return [rest === words ? name : name.replace(/(?<=.)@[^@]*$/, ''), ...rest.slice(1)];
  }
}

const expandHome = (path) => path.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, HOME);

function isCriticalFolder(target, cwd) {
  const expanded = expandHome(target).replace(/(^|\/)\*$/, '$1');
  const path = normalize(isAbsolute(expanded) ? expanded : resolve(cwd || '/', expanded)).replace(/(.)\/$/, '$1');
  return SYSTEM_FOLDER.test(path) || path === HOME || HOME.startsWith(`${path}/`) || basename(path) === '.git';
}

const flagValue = (args, ...names) => {
  for (const [i, arg] of args.entries()) {
    if (names.includes(arg)) return args[i + 1] ?? null;
    const long = names.find((n) => n.startsWith('--') && arg.startsWith(`${n}=`));
    if (long) return arg.slice(long.length + 1);
    const short = names.find((n) => !n.startsWith('--') && arg.startsWith(n) && arg.length > n.length);
    if (short) return arg.slice(short.length).replace(/^=/, '');
  }
  return null;
};

function positionals(args, valued) {
  const found = [];
  for (let i = 0; i < args.length; i++) {
    if (valued.has(args[i])) i++;
    else if (!args[i].startsWith('-')) found.push(args[i]);
  }
  return found;
}

function gitCommand(args, cwd) {
  const words = [...args];
  let dir = cwd;
  while (words[0]?.startsWith('-')) {
    if (words[0] === '-C' && words[1]) dir = resolve(dir || '/', expandHome(words[1]));
    words.splice(0, ['-C', '-c', '--git-dir', '--work-tree'].includes(words[0]) ? 2 : 1);
  }
  return { dir, action: words[0], words: words.slice(1) };
}

function branchesAt(dir, ctx) {
  const moved = ctx.switched?.dir === dir ? ctx.switched : null;
  return moved?.certain ? [moved.branch] : [...(moved?.candidates ?? []), ctx.branchOf(dir)];
}

function gitRule(args, ctx) {
  const { dir, action, words } = gitCommand(args, ctx.cwd);
  if (action !== 'push') return null;
  const refs = positionals(words, new Set(['-o', '--push-option', '--repo', '--receive-pack'])).slice(1);
  const targets = refs.map((ref) => ref.replace(/^\+/, '').split(':').at(-1).replace(/^refs\/heads\//, ''));
  const everything = words.some((w) => w === '--all' || w === '--mirror' || w === '--branches');
  const implicit = refs.length === 0 || targets.includes('HEAD') || targets.includes('@');
  const current = implicit && !everything ? branchesAt(dir, ctx).find(isBaseBranch) : null;
  const target = targets.find(isBaseBranch) ?? current ?? (everything ? 'every branch' : null);
  if (!target) return null;
  const forced = refs.some((ref) => ref.startsWith('+')) || words.some((w) => /^(--force(-with-lease)?(=.*)?|-[a-z]*f[a-z]*)$/.test(w));
  return forced ? deny(`a force push to ${target} rewrites shared history.`) : ask(`This pushes straight to ${target}, with no PR.`);
}

const GH_VALUES = new Set(['-R', '--repo', '--match-head-commit', '-b', '--body', '-F', '--body-file', '-t', '--subject', '-A', '--author-email', '-X', '--method',
  '-f', '--field', '--raw-field', '-H', '--header', '-q', '--jq', '--template', '--input', '--ref', '--visibility', '--hostname', '--cache', '-p', '--preview']);
const GRAPHQL_CHANGES = /(mergePullRequest|enablePullRequestAutoMerge|enqueuePullRequest|mergeBranch|createCommitOnBranch|(create|update|delete)Refs?\b|delete(Repository|BranchProtectionRule|RepositoryRuleset)|update(BranchProtectionRule|RepositoryRuleset))/;

function ghApiRule(args, line) {
  const sendsFields = args.some((a) => /^(-[fF]|--field|--raw-field|--input)/.test(a));
  const method = (flagValue(args, '-X', '--method') ?? (sendsFields ? 'POST' : 'GET')).toUpperCase();
  if (GRAPHQL_CHANGES.test(line)) return ask('This merges or changes a branch through the API, without the lane check.');
  if (method === 'GET' || /\bapi\s+(.*\s)?graphql\b/.test(line)) return null;
  const endpoint = positionals(args, GH_VALUES)[1] ?? '';
  if (/(pulls\/[^/\s]+\/(merge|ccr\/auto_merge)|\/merges)\b/.test(endpoint)) return ask('This merges through the API, without the lane check.');
  if (method === 'DELETE') return ask('This deletes something on GitHub.');
  if (/(rulesets|\/protection|\/dispatches|\/git\/refs|\/contents\/|\/actions\/(secrets|variables))/.test(endpoint)) return ask('This changes a branch, its protection or a secret, or starts a workflow, through the API.');
  return null;
}

function ghRule(args) {
  const [group, action, ...rest] = positionals(args, GH_VALUES);
  const line = `gh ${args.join(' ')}`;
  if (args.includes('--help')) return null;
  if (group === 'api') return ghApiRule(args, line);
  if (group === 'pr' && action === 'merge') {
    if (args.includes('--disable-auto')) return null;
    return { merge: { pr: rest[0] ?? null, repo: flagValue(args, '-R', '--repo'), sha: flagValue(args, '--match-head-commit'), bypass: args.includes('--auto') || args.includes('--admin') } };
  }
  if (group === 'repo' && ['delete', 'archive', 'rename'].includes(action)) return ask(`This runs gh repo ${action}.`);
  if (group === 'repo' && action === 'edit' && /--visibility/.test(line)) return ask('This changes who can see the repository.');
  if (['secret', 'variable'].includes(group) && ['set', 'delete'].includes(action)) return ask(`This changes a GitHub ${group}.`);
  if (group === 'workflow' && action === 'run' && /(deploy|release|publish|prod|rollback|terraform)/i.test(line)) return { deploy: true, ...ask('This starts a deploy workflow.') };
  return null;
}

const FLEET_VALUES = new Set(['--set', '--lane', '--epic', '--place', '--kind', '--detail', '--issue', '--repo', '--name']);

function fleetRule(args) {
  const [command] = positionals(args, FLEET_VALUES);
  const chosen = command === 'lane' ? flagValue(args, '--set') : ['task', 'start'].includes(command) ? flagValue(args, '--lane') : null;
  return chosen === 'ship' ? ask('This lets a task go to production without your review.') : null;
}

const DEPLOYS = [
  /^terraform\s+(.*\s)?(apply|destroy|import|state\s+(rm|mv|push))\b/, /^kubectl\s+(.*\s)?(apply|delete|scale|rollout\s+(restart|undo)|drain|patch|replace)\b/,
  /^helm\s+(.*\s)?(install|upgrade|uninstall|rollback)\b/, /^gcloud\s+.*\b(deploy|delete|update-traffic|add-iam-policy-binding|remove-iam-policy-binding|set-iam-policy)\b/,
  /^(firebase|firebase-tools|fly|flyctl|railway|wrangler|serverless|sls)\s+(deploy|publish|up)\b/, /^(vercel|netlify)\s.*--prod\b/,
  /^(npm|yarn|pnpm|bun)\s+(-\S+\s+)*publish\b/, /^(aws|az)\s+.*\b(delete|deploy|terminate|rm|rb)\b/, /^(gsutil|bq)\s+.*\brm\b/,
  /^((yarn|pnpm|bun|npm run)\s+)?prisma\s+(migrate\s+(reset|deploy)|db\s+push)\b/, /^supabase\s+(db\s+(push|reset)|functions\s+deploy)\b/,
];
const SQL_CLIENTS = new Set(['psql', 'mysql', 'mariadb', 'sqlite3', 'sqlcmd', 'mongosh', 'bq']);

const DESTROYS_DATA = /\b(drop\s+(table|column|database|schema)|truncate\s|delete\s+from)|\.(drop|dropDatabase|deleteMany)\(/i;
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[^\n]*\n([\s\S]*?)\n\s*\2\s*(?:\n|$)/g;
const heredocs = (command) => [...command.matchAll(HEREDOC)].map((m) => m[3]);
const readsInput = (args) => args.some((a) => /^-[a-z]*s$/.test(a)) || !args.some((a) => a !== '-' && !a.startsWith('-'));

function commandRules({ words, fedByPipe }, ctx) {
  const [name, ...args] = unwrap(words);
  if (!name) return [];
  const line = [name, ...args].join(' ');
  const inner = (text) => (ctx.depth < 4 ? assess(text, { ...ctx, depth: ctx.depth + 1 }) : []);

  if (name === 'eval') return inner(args.join(' '));
  if (SHELLS.has(name)) {
    const at = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    if (at >= 0 && args[at + 1]) return inner(args[at + 1]);
    if (readsInput(args)) {
      const piped = fedByPipe && ['echo', 'printf'].includes(ctx.previous?.[0]) ? [ctx.previous.slice(1).join(' ')] : [];
      return [fedByPipe && ctx.fetches ? ask('This downloads a script and runs it at once.') : null, ...[...piped, ...heredocs(ctx.command)].flatMap(inner)];
    }
  }
  if (INTERPRETERS.has(name) && fedByPipe && ctx.fetches && readsInput(args)) return [ask('This downloads a script and runs it at once.')];
  if (name === 'rm' && args.some((a) => /^(-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)$/.test(a))) {
    const critical = args.find((a) => !a.startsWith('-') && isCriticalFolder(a, ctx.cwd));
    if (critical) return [deny(`deleting ${critical} would remove a system folder, the home folder or a repository's history.`)];
  }
  if (/^mkfs/.test(name) || (name === 'dd' && args.some((a) => /^of=\/dev\/(?!null|zero)/.test(a)))) return [deny('this overwrites a disk.')];
  if (name === 'git') return [gitRule(args, ctx)];
  if (name === 'gh') return [ghRule(args)];
  if (name === 'claude' && (args.includes('--bare') || args.some((a) => /disableAllHooks/.test(a)))) return [ask('This starts a session without the safety hooks.')];
  if (name === 'bench-fleet' || name === 'fleet.mjs') return [fleetRule(args)];
  if (name === 'node' && /fleet\.mjs$/.test(args[0] ?? '')) return [fleetRule(args.slice(1))];
  if (['hc', 'herdr-core'].includes(name) && /\bbench\.lane=ship\b/.test(line)) return [ask('This lets a task go to production without your review.')];
  if (SQL_CLIENTS.has(name) && DESTROYS_DATA.test(fedByPipe || ctx.command.includes('<') ? ctx.command : line)) return [ask('This deletes data from a database.')];
  if (DEPLOYS.some((re) => re.test(line))) return [{ deploy: true, ...ask('This changes a live environment or publishes a package.') }];
  return [];
}

const GUARDED_FILES = [/[\\/]bench-fleet[\\/](policy\.json|lanes\.jsonl)$/, /[\\/]\.claude[^\\/]*[\\/]settings(\.local)?\.json$/];

function guardedFile(path, cwd) {
  const full = normalize(isAbsolute(path) ? path : resolve(cwd || '/', path));
  const policy = env.BENCH_FLEET_DIR ? join(env.BENCH_FLEET_DIR, 'policy.json') : null;
  const userLevel = full === policy || GUARDED_FILES[0].test(full) || (GUARDED_FILES[1].test(full) && full.startsWith(join(HOME, '.claude')));
  return userLevel ? deny(`${full} decides what sessions may do without the owner, so only the owner changes it. Show the change and let them run it with the ! prefix.`) : null;
}

const HIDDEN_PATH = /(^|[\s'"=:>/])\.(?![./\s]|$)[\w-]/;

export function holdable(verdict, command) {
  if (verdict?.decision !== 'ask' || !HIDDEN_PATH.test(command)) return verdict;
  return deny(`${verdict.reason} That question cannot be asked while the same command names a hidden file or folder. Run the risky step alone, in its own call.`);
}

const strictest = (verdicts) => verdicts.find((v) => v?.decision === 'deny') ?? verdicts.find((v) => v?.decision === 'ask') ?? null;

// `git checkout x` moves to a branch or restores a file, and only git knows which, so both branches stay possible.
function switchOf(name, args, cwd) {
  if (name !== 'git') return null;
  const { dir, action, words } = gitCommand(args, cwd);
  if (!['switch', 'checkout'].includes(action) || words.includes('--')) return null;
  const created = flagValue(words, '-c', '-b', '-C', '-B', '--create', '--orphan');
  const branch = created ?? positionals(words, new Set())[0];
  return branch ? { dir, branch, certain: action === 'switch' || Boolean(created) } : null;
}

export function assess(command, ctx) {
  if (typeof command !== 'string' || !command.trim()) return [];
  const context = { depth: 0, ...ctx, command };
  const masked = maskShellSyntax(command);
  const commands = simpleCommands(command);
  const names = commands.map((c) => unwrap(c.words)[0]);
  const fetches = names.some((n) => FETCHERS.has(n)) || /<\(\s*(curl|wget)\b/.test(masked);
  const found = [];

  if ((fetches || names.includes('nc')) && commands.some((c) => c.words.some((w) => CREDENTIALS.test(w)))) found.push(deny('this sends a credentials file over the network.'));
  if (/\b(sh|bash|zsh|source|python3?)\s+<\(\s*(curl|wget)\b/.test(masked)) found.push(ask('This downloads a script and runs it at once.'));

  let { cwd, switched } = context;
  let previous = null;
  for (const simple of commands) {
    const [name, ...args] = unwrap(simple.words);
    found.push(...commandRules(simple, { ...context, cwd, switched, previous, fetches }).filter(Boolean).map((v) => ({ cwd, ...v })));
    if (name === 'cd' && args[0]) cwd = resolve(cwd || '/', expandHome(args[0]));
    if (name === 'cd' && !args[0]) cwd = HOME;
    const next = switchOf(name, args, cwd);
    if (next) switched = { ...next, candidates: [next.branch, ...(!next.certain && switched?.dir === next.dir ? switched.candidates : [])] };
    previous = [name, ...args];
  }
  if (context.depth < 4) {
    for (const inner of commandSubstitutions(command)) found.push(...assess(inner, { ...context, cwd, switched, depth: context.depth + 1 }));
    for (const { target } of bashWriteTargets(command)) found.push(guardedFile(expandHome(target), cwd));
  }
  return found.filter(Boolean);
}

export function classify(command, ctx) {
  const found = assess(command, ctx);
  return strictest(found) ?? found.find((v) => v.merge) ?? null;
}

async function mergeVerdict(merge, dir) {
  if (env.CLAUDE_CODE_REMOTE === 'true') return deny('a cloud session stops at an open PR. Report the PR and let a local session merge it.');
  if (!merge.pr || !/^(#?\d+|https:\/\/github\.com\/\S+)$/.test(merge.pr)) return deny('name the PR by its number, so the merge is checked against the right one: gh pr merge <number> ...');
  const [{ mergeLane }, { parseTask }, { repoOf }] = await Promise.all([
    import('../skills/fleet/scripts/fleet.mjs'), import('../skills/fleet/scripts/lib/github.mjs'), import('../skills/fleet/scripts/lib/pyramid.mjs'),
  ]);
  const task = parseTask(merge.pr, merge.repo ?? repoOf(dir));
  const lane = await mergeLane(task);
  if (lane.lane === 'review') return ask(`Merge ${task.id} into ${lane.base}? It is in the review lane: ${lane.reasons.join('; ')}.`);
  if (merge.bypass) return ask(`Merge ${task.id} with --auto or --admin? That skips the check of the exact commit.`);
  if (merge.sha !== lane.sha) return deny(`pin the merge to the commit that was checked: add --match-head-commit ${lane.sha}`);
  return null;
}

async function deployVerdict(command, verdict, dir) {
  const [{ repoPolicy }, { repoOf }] = await Promise.all([import('../skills/fleet/scripts/lib/store.mjs'), import('../skills/fleet/scripts/lib/pyramid.mjs')]);
  const allowed = repoPolicy(repoOf(dir))?.deploy ?? [];
  if (!allowed.includes(command.trim()) || !env.HC_TERMINAL_ID) return verdict;
  const terminal = JSON.parse(execFileSync('herdr-core', ['get', env.HC_TERMINAL_ID, '--json'], { encoding: 'utf8', timeout: 3000 }));
  return terminal.labels?.['bench.lane'] === 'ship' ? null : verdict;
}

async function evaluate(payload) {
  const input = payload.tool_input ?? {};
  if (payload.tool_name !== 'Bash') return guardedFile(input.file_path ?? input.notebook_path ?? '', payload.cwd);
  return holdable(await commandVerdict(input.command, payload.cwd), input.command);
}

async function commandVerdict(command, dir) {
  const found = assess(command, { cwd: dir, branchOf: (folder) => branchContext(folder)?.branch ?? null });
  if (found.some((v) => v.decision === 'deny')) return strictest(found);
  return strictest(await Promise.all(found.map((v) => (v.merge ? mergeVerdict(v.merge, v.cwd) : v.deploy ? deployVerdict(command, v, v.cwd) : v))));
}

function emit(verdict) {
  if (!verdict) return exit(0);
  const permissionDecisionReason = verdict.decision === 'deny' ? `bench safety: ${verdict.reason}` : verdict.reason;
  const output = JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: verdict.decision, permissionDecisionReason } });
  return stdout.write(output, () => exit(0));
}

const RISKY = /\b(merge|push|deploy|rm|terraform|kubectl|gcloud|publish|drop)\b/i;

async function main() {
  const chunks = [];
  for await (const chunk of stdin) chunks.push(chunk);
  let payload;
  try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return exit(0); }
  const unchecked = ask('The safety check could not finish, so this needs your yes.');
  const fallback = holdable(unchecked, payload.tool_input?.command ?? '');
  setTimeout(() => emit(fallback), DEADLINE_MS);
  try {
    return emit(await evaluate(payload));
  } catch {
    return emit(RISKY.test(payload.tool_input?.command ?? '') ? fallback : null);
  }
}

if (import.meta.url === pathToFileURL(argv[1] ?? '').href) main();
