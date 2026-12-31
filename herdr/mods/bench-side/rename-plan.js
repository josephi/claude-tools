const MAX_NAME = 60;
const clean = (name) => name.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, MAX_NAME);

export function planRenames({ changed, applied, addressOf, panes, tabs }) {
  const actions = [];
  const seen = {};
  for (const { sessionId, pid, name } of changed) {
    const pane = panes.find((p) => p.terminal && p.terminal === addressOf.get(pid));
    if (!pane) continue;
    seen[sessionId] = name;
    const shares = panes.filter((p) => p.tab === pane.tab && p.app).length > 1;
    const tab = tabs.find((t) => t.id === pane.tab);
    const firstSight = applied[sessionId] === undefined;
    if (firstSight && (shares ? pane.name : tab?.named)) continue;
    actions.push(shares
      ? { command: "pane.rename", args: { pane: pane.pane, name: clean(name) } }
      : { command: "tab.rename", args: { id: pane.tab, name: clean(name) } });
  }
  return { actions, seen };
}
