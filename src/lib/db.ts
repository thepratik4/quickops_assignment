import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runDeterministicAssignment } from "./assignment";
import {
  Agent,
  AgentWithUsage,
  AssignmentRunResult,
  CreateRequestInput,
  OpsRequest,
  Priority,
  Skill,
  UnassignedReason,
} from "./types";

interface SeedData {
  agents: Array<{
    id: string;
    name: string;
    skills: Skill[];
    capacityPoints: number;
  }>;
  requests: Array<{
    id: string;
    title: string;
    priority: Priority;
    createdAt: string;
    skill: Skill;
    effortPoints: number;
  }>;
}

interface AgentRow {
  id: string;
  name: string;
  skills: string;
  capacity_points: number;
}

interface RequestRow {
  id: string;
  title: string;
  priority: number;
  created_at: string;
  skill: string;
  effort_points: number;
  assigned_agent_id: string | null;
  unassigned_reason: string | null;
}

function getDefaultDbPath(): string {
  return (
    process.env.QUICKOPS_DB_PATH ||
    path.join(process.cwd(), "data", "quickops.db")
  );
}

function getDefaultSeedPath(): string {
  return process.env.QUICKOPS_SEED_PATH || path.join(process.cwd(), "seed.json");
}

function mapAgentRow(row: AgentRow): Agent {
  return {
    id: row.id,
    name: row.name,
    skills: JSON.parse(row.skills) as Skill[],
    capacityPoints: row.capacity_points,
  };
}

function mapRequestRow(row: RequestRow): OpsRequest {
  return {
    id: row.id,
    title: row.title,
    priority: row.priority as Priority,
    createdAt: row.created_at,
    skill: row.skill as Skill,
    effortPoints: row.effort_points,
    assignedAgentId: row.assigned_agent_id,
    unassignedReason: (row.unassigned_reason as UnassignedReason | null) ?? null,
  };
}

export class OpsStore {
  private db: DatabaseSync;
  private seedPath: string;

  constructor(dbPath = getDefaultDbPath(), seedPath = getDefaultSeedPath()) {
    this.seedPath = seedPath;

    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }

    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchemaAndSeed();
  }

  private initSchemaAndSeed(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        skills TEXT NOT NULL,
        capacity_points INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        priority INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        skill TEXT NOT NULL,
        effort_points INTEGER NOT NULL,
        assigned_agent_id TEXT REFERENCES agents(id),
        unassigned_reason TEXT
      );
    `);

    const seededRow = this.db
      .prepare("SELECT value FROM meta WHERE key = 'seeded'")
      .get() as { value: string } | undefined;

    if (seededRow?.value === "true") {
      return;
    }

    const raw = fs.readFileSync(this.seedPath, "utf8");
    const seed = JSON.parse(raw) as SeedData;

    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const checkAgain = this.db
        .prepare("SELECT value FROM meta WHERE key = 'seeded'")
        .get() as { value: string } | undefined;

      if (checkAgain?.value !== "true") {
        const insertAgent = this.db.prepare(`
          INSERT OR IGNORE INTO agents (id, name, skills, capacity_points)
          VALUES (?, ?, ?, ?)
        `);

        for (const agent of seed.agents) {
          insertAgent.run(
            agent.id,
            agent.name,
            JSON.stringify(agent.skills),
            agent.capacityPoints
          );
        }

        const insertRequest = this.db.prepare(`
          INSERT OR IGNORE INTO requests (
            id, title, priority, created_at, skill, effort_points, assigned_agent_id, unassigned_reason
          )
          VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)
        `);

        for (const req of seed.requests) {
          insertRequest.run(
            req.id,
            req.title,
            req.priority,
            req.createdAt,
            req.skill,
            req.effortPoints
          );
        }

        this.db
          .prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', 'true')")
          .run();
      }

      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  listAgents(): AgentWithUsage[] {
    const agentRows = this.db
      .prepare("SELECT id, name, skills, capacity_points FROM agents ORDER BY id ASC")
      .all() as unknown as AgentRow[];

    const usageRows = this.db
      .prepare(`
        SELECT assigned_agent_id AS agent_id, COALESCE(SUM(effort_points), 0) AS used_points
        FROM requests
        WHERE assigned_agent_id IS NOT NULL
        GROUP BY assigned_agent_id
      `)
      .all() as unknown as Array<{ agent_id: string; used_points: number }>;

    const usedByAgent = new Map<string, number>();
    for (const row of usageRows) {
      usedByAgent.set(row.agent_id, Number(row.used_points));
    }

    return agentRows.map((row) => {
      const agent = mapAgentRow(row);
      const usedPoints = usedByAgent.get(agent.id) ?? 0;
      return {
        ...agent,
        usedPoints,
        remainingPoints: agent.capacityPoints - usedPoints,
      };
    });
  }

  listRequests(): OpsRequest[] {
    const rows = this.db
      .prepare(`
        SELECT id, title, priority, created_at, skill, effort_points, assigned_agent_id, unassigned_reason
        FROM requests
        ORDER BY priority ASC, created_at ASC, id ASC
      `)
      .all() as unknown as RequestRow[];

    return rows.map(mapRequestRow);
  }

  createRequest(input: CreateRequestInput): OpsRequest {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const id = this.generateNextRequestId();
      const createdAt = new Date().toISOString();

      this.db
        .prepare(`
          INSERT INTO requests (
            id, title, priority, created_at, skill, effort_points, assigned_agent_id, unassigned_reason
          )
          VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)
        `)
        .run(id, input.title, input.priority, createdAt, input.skill, input.effortPoints);

      this.db.exec("COMMIT;");

      return {
        id,
        title: input.title,
        priority: input.priority,
        createdAt,
        skill: input.skill,
        effortPoints: input.effortPoints,
        assignedAgentId: null,
        unassignedReason: null,
      };
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  runAssignment(): AssignmentRunResult {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const agentRows = this.db
        .prepare("SELECT id, name, skills, capacity_points FROM agents ORDER BY id ASC")
        .all() as unknown as AgentRow[];
      const requestRows = this.db
        .prepare(`
          SELECT id, title, priority, created_at, skill, effort_points, assigned_agent_id, unassigned_reason
          FROM requests
          ORDER BY priority ASC, created_at ASC, id ASC
        `)
        .all() as unknown as RequestRow[];

      const agents = agentRows.map(mapAgentRow);
      const requests = requestRows.map(mapRequestRow);

      const { updatedRequests, result } = runDeterministicAssignment(agents, requests);

      const updateStmt = this.db.prepare(`
        UPDATE requests
        SET assigned_agent_id = ?, unassigned_reason = ?
        WHERE id = ? AND assigned_agent_id IS NULL
      `);

      for (const req of updatedRequests) {
        if (req.assignedAgentId !== null || req.unassignedReason !== null) {
          updateStmt.run(req.assignedAgentId, req.unassignedReason, req.id);
        }
      }

      this.db.exec("COMMIT;");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  private generateNextRequestId(): string {
    const rows = this.db
      .prepare("SELECT id FROM requests")
      .all() as unknown as Array<{ id: string }>;

    let maxNum = 100;
    const existingIds = new Set<string>();

    for (const row of rows) {
      existingIds.add(row.id);
      const match = /^R(\d+)$/.exec(row.id);
      if (match) {
        const num = Number.parseInt(match[1], 10);
        if (num > maxNum) {
          maxNum = num;
        }
      }
    }

    let candidate = `R${maxNum + 1}`;
    let offset = 2;
    while (existingIds.has(candidate)) {
      candidate = `R${maxNum + offset}`;
      offset += 1;
    }

    return candidate;
  }

  close(): void {
    this.db.close();
  }
}

declare global {
  var __quickOpsStore: OpsStore | undefined;
}

export function getStore(): OpsStore {
  if (!globalThis.__quickOpsStore) {
    globalThis.__quickOpsStore = new OpsStore();
  }
  return globalThis.__quickOpsStore;
}
