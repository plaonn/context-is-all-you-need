export function mergeSingleAgent(workspaceKey: string, agentKeys: string[]) {
  return {
    workspaceKey,
    mergedAgent: agentKeys.length === 1 ? agentKeys[0] : null,
    dotAgents: agentKeys,
  };
}
