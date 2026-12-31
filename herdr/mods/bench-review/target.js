const describe = (agent) => ({ address: agent.address, name: [agent.space_name, agent.title].filter(Boolean).join(" · ") || agent.address });

export function chooseTarget(agents, terminal) {
  const wanted = agents.find((a) => a.address === terminal);
  return wanted ? describe(wanted) : null;
}

export function rotate(agents, address) {
  const at = agents.findIndex((a) => a.address === address);
  return agents[(at + 1) % agents.length]?.address ?? null;
}
