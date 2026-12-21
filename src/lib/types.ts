export const VALID_SKILLS = ["api", "ui", "data", "security"] as const;
export type Skill = (typeof VALID_SKILLS)[number];

export const VALID_PRIORITIES = [1, 2, 3] as const;
export type Priority = (typeof VALID_PRIORITIES)[number];

export type UnassignedReason = "no_matching_skill" | "no_capacity";

export interface Agent {
  id: string;
  name: string;
  skills: Skill[];
  capacityPoints: number;
}

export interface AgentWithUsage extends Agent {
  usedPoints: number;
  remainingPoints: number;
}

export interface OpsRequest {
  id: string;
  title: string;
  priority: Priority;
  createdAt: string;
  skill: Skill;
  effortPoints: number;
  assignedAgentId: string | null;
  unassignedReason: UnassignedReason | null;
}

export interface CreateRequestInput {
  title: string;
  priority: Priority;
  skill: Skill;
  effortPoints: number;
}

export interface AssignmentRunResult {
  assignedCount: number;
  unassignedIds: string[];
  assignments: Array<{
    requestId: string;
    agentId: string;
  }>;
  unassigned: Array<{
    requestId: string;
    reason: UnassignedReason;
  }>;
}
