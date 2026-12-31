const LIVE_QUESTION_SCORE = 100;

export function safeUrl(url) {
  return /^https:\/\/(github\.com|claude\.ai)\//.test(url ?? "") ? url : null;
}

const byUrgency = (a, b) => (b.score ?? 0) - (a.score ?? 0) || (a.since ?? Infinity) - (b.since ?? Infinity);

const sinceMs = (since) => (typeof since === "string" ? Date.parse(since) : since) || null;

export function mergeAttention(agents, items) {
  const live = new Map(agents.map((agent) => [agent.address, agent]));
  const reported = items.map((item) => ({ ...item, since: sinceMs(item.since) }));
  const known = new Map(reported.filter((item) => item.kind === "question" && item.address).map((item) => [item.address, item]));
  const questions = agents.filter((agent) => agent.status === "blocked").map((agent) => ({
    id: `question:${agent.address}`, kind: "question", score: LIVE_QUESTION_SCORE,
    title: agent.title || agent.space_name, detail: agent.space_name, address: agent.address, url: null, since: agent.since,
    ...known.get(agent.address),
  }));
  const elsewhere = reported.filter((item) => item.kind === "question" && !live.has(item.address));
  return {
    questions: [...questions, ...elsewhere].sort(byUrgency),
    pulls: reported.filter((item) => item.kind === "pr").sort(byUrgency),
    findings: reported.filter((item) => item.kind === "finding").sort(byUrgency),
    finished: agents.filter((agent) => agent.status === "done").map((agent) => ({
      id: `done:${agent.address}`, kind: "done", title: agent.title || agent.space_name, detail: agent.space_name, address: agent.address, since: agent.since,
    })).sort(byUrgency),
  };
}

export function fleetNodes(status) {
  if (!status) return [];
  const rows = [];
  if (status.hq) rows.push({ depth: 0, node: status.hq });
  for (const epic of status.epics ?? []) {
    rows.push({ depth: 0, epic, node: epic.lead });
    for (const worker of epic.workers ?? []) rows.push({ depth: 1, node: worker });
  }
  for (const node of status.loose ?? []) rows.push({ depth: 0, node });
  return rows;
}

export function sessionFor(item, status, liveAddresses) {
  if (item.address && liveAddresses.has(item.address)) return { address: item.address };
  const owner = fleetNodes(status).map((row) => row.node).find((node) => node?.pr?.url && node.pr.url === item.url);
  if (owner?.address && liveAddresses.has(owner.address)) return { address: owner.address };
  return safeUrl(owner?.url) ? { url: owner.url } : null;
}

export function age(since, now) {
  if (!since) return "";
  const minutes = Math.max(0, Math.floor((now - since) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}
