import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OpsStore } from "@/lib/db";

const tempDirs: string[] = [];

function makeTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quickops-test-"));
  tempDirs.push(dir);
  return path.join(dir, "test.db");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("OpsStore persistence and idempotency", () => {
  it("seeds agents and requests on first run and persists new requests and assignments across restarts", () => {
    const dbPath = makeTempDbPath();

    const store1 = new OpsStore(dbPath);
    expect(store1.listAgents()).toHaveLength(3);
    expect(store1.listRequests()).toHaveLength(9);

    const firstRun = store1.runAssignment();
    expect(firstRun.assignedCount).toBe(6);
    expect(firstRun.unassignedIds).toEqual(["R105", "R106", "R108"]);

    const created = store1.createRequest({
      title: "Add audit logging",
      priority: 1,
      skill: "security",
      effortPoints: 2,
    });
    expect(created.id).toBe("R110");
    expect(created.assignedAgentId).toBeNull();
    store1.close();

    // Simulate server restart with a new store instance pointing to the same DB file
    const store2 = new OpsStore(dbPath);
    const requestsAfterRestart = store2.listRequests();
    expect(requestsAfterRestart).toHaveLength(10);

    const persistedR101 = requestsAfterRestart.find((r) => r.id === "R101");
    expect(persistedR101?.assignedAgentId).toBe("A2");

    const persistedR110 = requestsAfterRestart.find((r) => r.id === "R110");
    expect(persistedR110?.title).toBe("Add audit logging");

    const secondRun = store2.runAssignment();
    expect(secondRun.assignedCount).toBe(0);
    expect(secondRun.unassignedIds).toEqual(["R105", "R110", "R106", "R108"]);

    // Running again with no new requests makes zero changes
    const thirdRun = store2.runAssignment();
    expect(thirdRun.assignedCount).toBe(0);
    expect(thirdRun.unassignedIds).toEqual(["R105", "R110", "R106", "R108"]);

    store2.close();
  });
});
