import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getAgents } from "@/app/api/agents/route";
import { POST as postAssign } from "@/app/api/assign/route";
import { GET as getRequests, POST as postRequest } from "@/app/api/requests/route";

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "quickops-api-"));
  process.env.QUICKOPS_DB_PATH = path.join(tempDir, "api.db");
  globalThis.__quickOpsStore?.close();
  globalThis.__quickOpsStore = undefined;
});

afterEach(() => {
  globalThis.__quickOpsStore?.close();
  globalThis.__quickOpsStore = undefined;
  delete process.env.QUICKOPS_DB_PATH;
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe("API routes", () => {
  it("lists agents and requests, creates valid requests, rejects bad input, and runs assignment idempotently", async () => {
    const agentsRes = await getAgents();
    expect(agentsRes.status).toBe(200);
    const agentsJson = await agentsRes.json();
    expect(agentsJson.agents).toHaveLength(3);

    const badJsonReq = new Request("http://localhost/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    const badJsonRes = await postRequest(badJsonReq);
    expect(badJsonRes.status).toBe(400);

    const invalidReq = new Request("http://localhost/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "No",
        priority: 1,
        skill: "api",
        effortPoints: 2,
      }),
    });
    const invalidRes = await postRequest(invalidReq);
    expect(invalidRes.status).toBe(400);

    const createReq = new Request("http://localhost/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Verify webhook retries",
        priority: 3,
        skill: "ui",
        effortPoints: 1,
      }),
    });
    const createRes = await postRequest(createReq);
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    expect(createdBody.request.id).toBe("R110");

    const assign1Res = await postAssign();
    expect(assign1Res.status).toBe(200);
    const assign1 = await assign1Res.json();
    expect(assign1.assignedCount).toBe(7);
    expect(assign1.unassignedIds).toEqual(["R105", "R106", "R108"]);

    const assign2Res = await postAssign();
    expect(assign2Res.status).toBe(200);
    const assign2 = await assign2Res.json();
    expect(assign2.assignedCount).toBe(0);
    expect(assign2.unassignedIds).toEqual(["R105", "R106", "R108"]);

    const filteredRes = await getRequests(
      new Request("http://localhost/api/requests?assignment=unassigned")
    );
    expect(filteredRes.status).toBe(200);
    const filteredJson = await filteredRes.json();
    expect(filteredJson.requests.map((r: { id: string }) => r.id)).toEqual([
      "R105",
      "R106",
      "R108",
    ]);
  });
});
