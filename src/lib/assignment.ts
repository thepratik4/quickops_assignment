import { Agent, AssignmentRunResult, OpsRequest, UnassignedReason } from "./types";

function compareStringsAsc(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function compareRequestsForQueue(a: OpsRequest, b: OpsRequest): number {
  if (a.priority !== b.priority) {
    return a.priority - b.priority;
  }

  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }

  const createdCmp = compareStringsAsc(a.createdAt, b.createdAt);
  if (createdCmp !== 0) {
    return createdCmp;
  }

  return compareStringsAsc(a.id, b.id);
}

export function computeRemainingCapacity(
  agents: Agent[],
  requests: OpsRequest[]
): Map<string, number> {
  const remaining = new Map<string, number>();

  for (const agent of agents) {
    remaining.set(agent.id, agent.capacityPoints);
  }

  for (const req of requests) {
    if (req.assignedAgentId !== null) {
      const current = remaining.get(req.assignedAgentId);
      if (current !== undefined) {
        remaining.set(req.assignedAgentId, current - req.effortPoints);
      }
    }
  }

  return remaining;
}

export function runDeterministicAssignment(
  agents: Agent[],
  requests: OpsRequest[]
): {
  updatedRequests: OpsRequest[];
  result: AssignmentRunResult;
} {
  const remainingCapacity = computeRemainingCapacity(agents, requests);
  const unassignedQueue = requests
    .filter((req) => req.assignedAgentId === null)
    .slice()
    .sort(compareRequestsForQueue);

  const updatesById = new Map<string, OpsRequest>();
  const assignments: Array<{ requestId: string; agentId: string }> = [];
  const unassigned: Array<{ requestId: string; reason: UnassignedReason }> = [];

  for (const req of unassignedQueue) {
    const skilledAgents = agents.filter((agent) =>
      agent.skills.includes(req.skill)
    );

    if (skilledAgents.length === 0) {
      const updated: OpsRequest = {
        ...req,
        assignedAgentId: null,
        unassignedReason: "no_matching_skill",
      };
      updatesById.set(req.id, updated);
      unassigned.push({ requestId: req.id, reason: "no_matching_skill" });
      continue;
    }

    const eligibleAgents = skilledAgents.filter((agent) => {
      const rem = remainingCapacity.get(agent.id) ?? 0;
      return rem >= req.effortPoints;
    });

    if (eligibleAgents.length === 0) {
      const updated: OpsRequest = {
        ...req,
        assignedAgentId: null,
        unassignedReason: "no_capacity",
      };
      updatesById.set(req.id, updated);
      unassigned.push({ requestId: req.id, reason: "no_capacity" });
      continue;
    }

    eligibleAgents.sort((a, b) => {
      const remAfterA = (remainingCapacity.get(a.id) ?? 0) - req.effortPoints;
      const remAfterB = (remainingCapacity.get(b.id) ?? 0) - req.effortPoints;
      if (remAfterA !== remAfterB) {
        return remAfterB - remAfterA;
      }
      return compareStringsAsc(a.id, b.id);
    });

    const chosen = eligibleAgents[0];
    const currentRem = remainingCapacity.get(chosen.id) ?? 0;
    remainingCapacity.set(chosen.id, currentRem - req.effortPoints);

    const updated: OpsRequest = {
      ...req,
      assignedAgentId: chosen.id,
      unassignedReason: null,
    };
    updatesById.set(req.id, updated);
    assignments.push({ requestId: req.id, agentId: chosen.id });
  }

  const updatedRequests = requests.map(
    (req) => updatesById.get(req.id) ?? req
  );

  return {
    updatedRequests,
    result: {
      assignedCount: assignments.length,
      unassignedIds: unassigned.map((item) => item.requestId),
      assignments,
      unassigned,
    },
  };
}
