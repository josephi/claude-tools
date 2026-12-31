// How the agents list shows which program an agent is (Claude Code, Codex, pi…), picked in the
// list's menu and kept in shared state, so every copy agrees. Pure.
export const AGENT_TYPE_KEY = "pets.agentType";
export const AGENT_TYPE_STYLES = [
  { id: "line", label: "Second line" },
  { id: "badge", label: "Badge on the pet" },
  { id: "inline", label: "Icon before the name" },
  { id: "right", label: "Icon on the right" },
];
export const agentTypeStyle = (value) => (AGENT_TYPE_STYLES.some((s) => s.id === value) ? value : "inline");

// The command palette's entries (mod.json) run "pets.type-<id>"; a shown list copy hears them.
export const styleCommand = (id) => `type-${id}`;
export const styleFromCommand = (cmd) => {
  const id = typeof cmd === "string" && cmd.startsWith("type-") ? cmd.slice(5) : null;
  return AGENT_TYPE_STYLES.some((s) => s.id === id) ? id : null;
};
