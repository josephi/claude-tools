const link = (text, url) => (url ? `[${text}](${url})` : text);
const describe = (item) => `${link(item.title, item.url)}: ${item.reason}${item.detail ? ` (${item.detail})` : ''}`;

export function digestText({ items, snapshot, merged, findings, lanes = [] }) {
  const decisions = items.filter((i) => i.kind !== 'finding');
  const [next, ...rest] = decisions.length ? decisions : items;
  const { working, blocked, cloud } = snapshot.counts;
  const lines = [`# Daily digest, ${snapshot.generatedAt.slice(0, 10)}`, ''];

  lines.push(next ? `**Do this next:** ${describe(next)}` : '**Do this next:** nothing needs you. Pick the next ticket.');
  if (rest.length) {
    lines.push('', '## Then');
    rest.slice(0, 4).forEach((item, i) => lines.push(`${i + 1}. ${describe(item)}`));
    if (rest.length > 4) lines.push(`${rest.length - 4} more: \`bench-fleet attention\``);
  }

  lines.push('', '## Running', `${working} working, ${blocked} waiting for you, ${cloud} in the cloud`);
  for (const epic of snapshot.epics) {
    const busy = epic.workers.filter((w) => w.status === 'working').length;
    lines.push(`- ${link(epic.title, epic.url)}: ${epic.workers.length} sessions, ${busy} working`);
  }

  if (merged.length) {
    lines.push('', '## Merged since yesterday');
    merged.forEach((pr) => lines.push(`- ${link(`${pr.repo}#${pr.number}`, pr.url)} ${pr.title}`));
  }
  const shipped = lanes.filter((l) => l.lane === 'ship').length;
  if (shipped) lines.push('', `${shipped} task${shipped === 1 ? '' : 's'} went to the ship lane in the last day.`);
  if (findings.length) lines.push('', `## Triage`, `${findings.length} finding${findings.length === 1 ? '' : 's'} to sort: \`bench-fleet triage\``);
  if (snapshot.failed.length) {
    lines.push('', '## Could not read');
    snapshot.failed.forEach((f) => lines.push(`- ${f.repo}: ${f.error}`));
  }
  return lines.join('\n');
}
