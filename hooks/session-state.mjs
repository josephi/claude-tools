#!/usr/bin/env node
// Records whether each herdr session is mid-turn, so `bench-fleet resume` can reopen what a crash or restart cut off.
// Prints nothing and exits 0 always.

import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv, env, exit, stdin } from 'node:process';
import { configDir } from './lib/task-context.mjs';
import { readSession, removeSession, writeSession } from '../skills/fleet/scripts/lib/store.mjs';
import { terminalLabels } from '../skills/fleet/scripts/lib/resume.mjs';

const STATE = { SessionStart: 'idle', UserPromptSubmit: 'working', Stop: 'idle' };
const LEFT_ON_PURPOSE = new Set(['prompt_input_exit', 'logout', 'clear', 'resume']);

export function nextRecord(payload, previous, terminal, now = new Date().toISOString()) {
  const compacted = payload.hook_event_name === 'SessionStart' && payload.source === 'compact';
  const state = compacted ? previous?.state ?? 'idle' : STATE[payload.hook_event_name];
  if (!state) return previous;
  // SessionStart on a resume names a file under the current folder, even when the conversation is saved under another one.
  const savedAt = payload.source === 'resume' ? null : payload.transcript_path;
  const { paused, ...kept } = previous ?? {};
  if (paused && payload.hook_event_name === 'Stop') kept.paused = true;
  return {
    ...kept, sessionId: payload.session_id, cwd: previous?.cwd ?? payload.cwd, terminal,
    transcript: savedAt ?? previous?.transcript,
    name: payload.session_title ?? previous?.name ?? null, state, at: now,
  };
}

function sessionName(pid) {
  try { return JSON.parse(readFileSync(join(configDir(), 'sessions', `${Number(pid)}.json`), 'utf8')).name ?? null; } catch { return null; }
}

export const endedOnPurpose = (payload) => payload.hook_event_name === 'SessionEnd' && LEFT_ON_PURPOSE.has(payload.reason);

async function main() {
  const chunks = [];
  for await (const chunk of stdin) chunks.push(chunk);
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const terminal = env.HC_TERMINAL_ID;
  if (!terminal || payload.agent_id || env.CLAUDE_CODE_ENTRYPOINT !== 'cli') return;
  if (payload.hook_event_name === 'SessionEnd') {
    if (endedOnPurpose(payload)) removeSession(payload.session_id);
    return;
  }
  const record = nextRecord({ session_title: sessionName(env.CLAUDE_PID) ?? undefined, ...payload }, readSession(payload.session_id), terminal);
  writeSession(record);
  if (payload.hook_event_name === 'Stop') return;
  const labels = await terminalLabels(terminal).catch(() => null);
  if (labels) writeSession({ ...(readSession(payload.session_id) ?? record), labels });
}

if (import.meta.url === pathToFileURL(argv[1] ?? '').href) {
  main().catch(() => {}).finally(() => exit(0));
}
