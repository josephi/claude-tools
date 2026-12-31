import { readdir, readFile } from "fs/promises";
import { checking, hc, home, panes, run, setShared, shared, spaces, terminals, window } from "herdr";
import { planRenames } from "./rename-plan.js";

const APPLIED = "bench.names";
const CHECK_MS = 3000;
const RETRY_MS = 60000;
const elsewhere = new Map();
const isDue = ({ sessionId, name }) => {
  const tried = elsewhere.get(sessionId);
  return !tried || tried.name !== name || Date.now() - tried.at > RETRY_MS;
};

async function sessionNames(folder) {
  const files = (await readdir(folder)).filter((file) => /^\d+\.json$/.test(file));
  const records = await Promise.all(files.map((file) => readFile(`${folder}/${file}`, "utf8").then(JSON.parse, () => null)));
  return records.filter((record) => record?.nameSource === "user" && record.name && record.sessionId);
}

async function terminalsByPid() {
  const local = terminals().filter((terminal) => !terminal.address.includes("/"));
  const details = await Promise.all(local.map(async ({ address }) => {
    try { return JSON.parse((await hc(["get", address, "--json"])).stdout); } catch { return null; }
  }));
  return new Map(details.filter(Boolean).flatMap((t) => [[t.pid, t.address], [t.foreground?.pid, t.address]]));
}

async function applyNames(folder) {
  const applied = shared(APPLIED) ?? {};
  const changed = (await sessionNames(folder)).filter((record) => applied[record.sessionId] !== record.name && isDue(record));
  if (!changed.length) return;
  const { actions, seen } = planRenames({
    changed, applied, addressOf: await terminalsByPid(), panes: panes(), tabs: spaces().flatMap((space) => space.tabs),
  });
  for (const { sessionId, name } of changed) if (!seen[sessionId]) elsewhere.set(sessionId, { name, at: Date.now() });
  for (const { command, args } of actions) run(command, args);
  if (Object.keys(seen).length) setShared(APPLIED, { ...applied, ...seen });
}

export function followSessionNames(cx) {
  if (checking()) return;
  const folder = `${home()}/.claude/sessions`;
  let busy = false;
  const check = (cx) => {
    if (busy || !window()?.visible) return;
    busy = true;
    cx.spawn(async () => {
      try {
        await applyNames(folder);
      } catch (error) {
        console.error(`bench-side: session names: ${error?.message ?? error}`);
      } finally {
        busy = false;
      }
    });
  };
  cx.timer.every(CHECK_MS, check);
  check(cx);
}
