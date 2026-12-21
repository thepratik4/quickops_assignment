import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runDeterministicAssignment } from "@/lib/assignment";
import { Agent, OpsRequest } from "@/lib/types";

function loadSeedFixtures(): { agents: Agent[]; requests: OpsRequest[] } {
  const raw = fs.readFileSync(path.join(process.cwd(), "seed.json"), "utf8");
  const parsed = JSON.parse(raw) as {
    agents: Agent[];
    requests: Array<Omit<OpsRequest, "assignedAgentId" | "unassignedReason">>;
  };

  return {
    agents: parsed.agents,
    requests: parsed.requests.map((req) => ({
      ...req,
      assignedAgentId: null,
      unassignedReason: null,
    })),
  };
}

describe("runDeterministicAssignment", () => {
  it("assigns seed requests deterministically and records expected unassigned reasons", () => {
    const { agents, requests } = loadSeedFixtures();
    const { updatedRequests, result } = runDeterministicAssignment(agents, requests);

    expect(result.assignedCount).toBe(6);
    expect(result.unassignedIds).toEqual(["R105", "R106", "R108"]);

    const byId = new Map(updatedRequests.map((req) => [req.id, req]));
    expect(byId.get("R101")?.assignedAgentId).toBe("A2");
    expect(byId.get("R103")?.assignedAgentId).toBe("A3");
    expect(byId.get("R105")?.assignedAgentId).toBeNull();
    expect(byId.get("R105")?.unassignedReason).toBe("no_matching_skill");
    expect(byId.get("R102")?.assignedAgentId).toBe("A1");
    expect(byId.get("R106")?.assignedAgentId).toBeNull();
    expect(byId.get("R106")?.unassignedReason).toBe("no_capacity");
    expect(byId.get("R107")?.assignedAgentId).toBe("A1");
    expect(byId.get("R108")?.assignedAgentId).toBeNull();
    expect(byId.get("R108")?.unassignedReason).toBe("no_capacity");
    expect(byId.get("R104")?.assignedAgentId).toBe("A2");
    // R109 ties between A2 and A3 (both 0 remaining); lowest agent ID A2 wins.
    expect(byId.get("R109")?.assignedAgentId).toBe("A2");
  });

  it("records no_matching_skill when no agent has the required skill", () => {
    const agents: Agent[] = [
      { id: "A1", name: "Anika", skills: ["api"], capacityPoints: 5 },
    ];
    const requests: OpsRequest[] = [
      {
        id: "R1",
        title: "Audit auth headers",
        priority: 1,
        createdAt: "2026-11-10T09:00:00Z",
        skill: "security",
        effortPoints: 1,
        assignedAgentId: null,
        unassignedReason: null,
      },
    ];

    const { updatedRequests, result } = runDeterministicAssignment(agents, requests);
    expect(result.assignedCount).toBe(0);
    expect(result.unassigned).toEqual([
      { requestId: "R1", reason: "no_matching_skill" },
    ]);
    expect(updatedRequests[0].unassignedReason).toBe("no_matching_skill");
  });

  it("records no_capacity when skilled agents lack enough remaining capacity", () => {
    const agents: Agent[] = [
      { id: "A1", name: "Anika", skills: ["ui"], capacityPoints: 2 },
    ];
    const requests: OpsRequest[] = [
      {
        id: "R1",
        title: "Large redesign",
        priority: 1,
        createdAt: "2026-11-10T09:00:00Z",
        skill: "ui",
        effortPoints: 4,
        assignedAgentId: null,
        unassignedReason: null,
      },
    ];

    const { updatedRequests, result } = runDeterministicAssignment(agents, requests);
    expect(result.assignedCount).toBe(0);
    expect(result.unassigned).toEqual([
      { requestId: "R1", reason: "no_capacity" },
    ]);
    expect(updatedRequests[0].unassignedReason).toBe("no_capacity");
  });

  it("breaks capacity ties by choosing the lowest agent ID", () => {
    const agents: Agent[] = [
      { id: "A3", name: "Mira", skills: ["data"], capacityPoints: 4 },
      { id: "A1", name: "Anika", skills: ["data"], capacityPoints: 4 },
      { id: "A2", name: "Dev", skills: ["data"], capacityPoints: 4 },
    ];
    const requests: OpsRequest[] = [
      {
        id: "R1",
        title: "Backfill metrics",
        priority: 2,
        createdAt: "2026-11-10T09:00:00Z",
        skill: "data",
        effortPoints: 2,
        assignedAgentId: null,
        unassignedReason: null,
      },
    ];

    const { updatedRequests, result } = runDeterministicAssignment(agents, requests);
    expect(result.assignedCount).toBe(1);
    expect(updatedRequests[0].assignedAgentId).toBe("A1");
  });

  it("sorts requests by priority, then createdAt, then request ID", () => {
    const agents: Agent[] = [
      { id: "A1", name: "Anika", skills: ["api"], capacityPoints: 2 },
    ];
    const requests: OpsRequest[] = [
      {
        id: "R202",
        title: "Same time higher ID",
        priority: 1,
        createdAt: "2026-11-10T09:00:00Z",
        skill: "api",
        effortPoints: 2,
        assignedAgentId: null,
        unassignedReason: null,
      },
      {
        id: "R201",
        title: "Same time lower ID",
        priority: 1,
        createdAt: "2026-11-10T09:00:00Z",
        skill: "api",
        effortPoints: 2,
        assignedAgentId: null,
        unassignedReason: null,
      },
    ];

    const { updatedRequests } = runDeterministicAssignment(agents, requests);
    const byId = new Map(updatedRequests.map((req) => [req.id, req]));
    expect(byId.get("R201")?.assignedAgentId).toBe("A1");
    expect(byId.get("R202")?.assignedAgentId).toBeNull();
    expect(byId.get("R202")?.unassignedReason).toBe("no_capacity");
  });

  it("is idempotent on a second run and never changes existing assignments", () => {
    const { agents, requests } = loadSeedFixtures();
    const first = runDeterministicAssignment(agents, requests);
    const second = runDeterministicAssignment(agents, first.updatedRequests);

    expect(second.result.assignedCount).toBe(0);
    expect(second.result.assignments).toEqual([]);
    expect(second.result.unassignedIds).toEqual(first.result.unassignedIds);
    expect(second.updatedRequests).toEqual(first.updatedRequests);
  });
});
