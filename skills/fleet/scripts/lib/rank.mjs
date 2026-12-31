const HOUR = 3_600_000;
const FINDING_SCORE = { security: 75, bug: 35, question: 30, debt: 15, improvement: 10 };

const ASKS_IN_TEXT = /(\?|\b(needs?|waiting (for|on)|awaiting|your (ok|call|review|input|decision|approval)|go-ahead|approve|decide|which one)\b)/i;
export const asksInText = (node) => node.status !== 'working' && node.status !== 'blocked' && ASKS_IN_TEXT.test(node.summary ?? '');

const ageBonus = (since, now) => {
  const hours = (now - Date.parse(since ?? '')) / HOUR;
  return Number.isFinite(hours) && hours > 0 ? Math.min(10, hours / 6) : 0;
};

export function prNeed(pr) {
  if (pr.checks === 'fail') return { score: 70, reason: 'checks failed' };
  if (pr.isDraft) return null;
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return { score: 65, reason: 'changes requested' };
  if (pr.reviewDecision === 'APPROVED' && pr.checks === 'pass') return { score: 80, reason: 'approved, ready to merge' };
  if (pr.checks === 'pass') return { score: 60, reason: 'waiting for your review' };
  if (pr.checks === 'none') return { score: 50, reason: 'waiting for you, no check has run' };
  return null;
}

export function attentionItems({ nodes, prs, findings, now = Date.now() }) {
  const sessionOf = (pr) => nodes.find((n) => n.pr?.url === pr.url);
  const items = [
    ...nodes.filter((n) => n.status === 'blocked').map((n) => ({
      id: `question:${n.sessionId ?? n.address ?? n.name}`, kind: 'question', base: 100,
      title: n.name, detail: n.waitingFor ?? 'has a question for you', address: n.address, url: n.url ?? null,
      repo: n.repo, since: n.since ?? null, reason: 'a session is stopped until you answer',
    })),
    ...nodes.filter(asksInText).map((n) => ({
      id: `question:${n.sessionId ?? n.address ?? n.name}`, kind: 'question', base: 85,
      title: n.name, detail: n.summary, address: n.address, url: n.url ?? null,
      repo: n.repo, since: n.since ?? null, reason: 'finished its turn and asks for something',
    })),
    ...prs.flatMap((pr) => {
      const need = prNeed(pr);
      return need ? [{
        id: `pr:${pr.url}`, kind: 'pr', base: need.score, title: `${pr.repo}#${pr.number}`, detail: pr.title,
        address: sessionOf(pr)?.address ?? null, url: pr.url, repo: pr.repo, since: pr.updatedAt, reason: need.reason,
      }] : [];
    }),
    ...findings.map((f) => ({
      id: `finding:${f.id}`, kind: 'finding', base: FINDING_SCORE[f.kind] ?? 10, title: f.title, detail: f.detail ?? '',
      address: null, url: null, repo: f.repo, since: f.at, reason: `${f.kind} to triage`,
    })),
  ];
  return items
    .map(({ base, ...item }) => ({ ...item, score: Math.round((base + ageBonus(item.since, now)) * 10) / 10 }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
