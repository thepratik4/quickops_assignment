"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  AgentWithUsage,
  AssignmentRunResult,
  OpsRequest,
  Priority,
  Skill,
  UnassignedReason,
  VALID_SKILLS,
} from "@/lib/types";

interface OpsQueueAppProps {
  initialAgents: AgentWithUsage[];
  initialRequests: OpsRequest[];
}

const PRIORITY_LABELS: Record<Priority, string> = {
  1: "P1 · High",
  2: "P2 · Medium",
  3: "P3 · Low",
};

const REASON_LABELS: Record<UnassignedReason, string> = {
  no_matching_skill: "No matching skill",
  no_capacity: "Insufficient capacity",
};

function formatCreatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export default function OpsQueueApp({
  initialAgents,
  initialRequests,
}: OpsQueueAppProps) {
  const [agents, setAgents] = useState<AgentWithUsage[]>(initialAgents);
  const [requests, setRequests] = useState<OpsRequest[]>(initialRequests);

  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [assignmentFilter, setAssignmentFilter] = useState<string>("all");

  const [isRunningAssignment, setIsRunningAssignment] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>(2);
  const [skill, setSkill] = useState<Skill>("api");
  const [effortPoints, setEffortPoints] = useState<number>(2);
  const [formError, setFormError] = useState<string | null>(null);

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const agent of agents) {
      map.set(agent.id, agent.name);
    }
    return map;
  }, [agents]);

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (priorityFilter !== "all" && req.priority !== Number(priorityFilter)) {
        return false;
      }
      if (assignmentFilter === "assigned" && req.assignedAgentId === null) {
        return false;
      }
      if (assignmentFilter === "unassigned" && req.assignedAgentId !== null) {
        return false;
      }
      return true;
    });
  }, [requests, priorityFilter, assignmentFilter]);

  async function reloadQueue() {
    setIsRefreshing(true);
    try {
      const [agentsRes, requestsRes] = await Promise.all([
        fetch("/api/agents", { cache: "no-store" }),
        fetch("/api/requests", { cache: "no-store" }),
      ]);

      if (!agentsRes.ok || !requestsRes.ok) {
        throw new Error("Failed to refresh queue data.");
      }

      const agentsJson = (await agentsRes.json()) as { agents: AgentWithUsage[] };
      const requestsJson = (await requestsRes.json()) as { requests: OpsRequest[] };

      setAgents(agentsJson.agents);
      setRequests(requestsJson.requests);
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleRunAssignment() {
    setIsRunningAssignment(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/assign", { method: "POST" });
      const data = (await response.json()) as AssignmentRunResult & { error?: string };

      if (!response.ok) {
        throw new Error(data.error || "Could not run assignment.");
      }

      await reloadQueue();

      const assignedLabel =
        data.assignedCount === 1 ? "1 request" : `${data.assignedCount} requests`;

      if (data.unassigned.length === 0) {
        setFeedback({
          type: "success",
          message: `Assignment complete: assigned ${assignedLabel}. All requests are assigned.`,
        });
      } else {
        const details = data.unassigned
          .map((item) => `${item.requestId} (${REASON_LABELS[item.reason]})`)
          .join(", ");
        setFeedback({
          type: "success",
          message: `Assignment complete: assigned ${assignedLabel}. Unassigned (${data.unassigned.length}): ${details}.`,
        });
      }
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error ? error.message : "Failed to run assignment.",
      });
    } finally {
      setIsRunningAssignment(false);
    }
  }

  async function handleCreateRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFeedback(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      setFormError("Title must be between 3 and 120 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          priority,
          skill,
          effortPoints,
        }),
      });

      const data = (await response.json()) as {
        request?: OpsRequest;
        error?: string;
      };

      if (!response.ok || !data.request) {
        setFormError(data.error || "Could not create request.");
        return;
      }

      await reloadQueue();
      setTitle("");
      setPriority(2);
      setSkill("api");
      setEffortPoints(2);
      setFeedback({
        type: "success",
        message: `Added request ${data.request.id}: "${data.request.title}".`,
      });
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Failed to submit request."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="page">
      <header className="header">
        <div>
          <p className="brand">QuickOps</p>
          <h1 className="title">Ops Request Queue</h1>
          <p className="subtitle">
            Triage incoming requests and run deterministic skill-and-capacity assignment.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleRunAssignment}
          disabled={isRunningAssignment || isRefreshing}
        >
          {isRunningAssignment ? "Running assignment..." : "Run assignment"}
        </button>
      </header>

      {feedback && (
        <div
          role="status"
          className={`banner ${
            feedback.type === "success" ? "banner-success" : "banner-error"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            className="banner-close"
            aria-label="Dismiss message"
            onClick={() => setFeedback(null)}
          >
            ×
          </button>
        </div>
      )}

      <section aria-label="Agent capacity" className="agents-grid">
        {agents.map((agent) => {
          const usedPct =
            agent.capacityPoints > 0
              ? Math.min(100, Math.round((agent.usedPoints / agent.capacityPoints) * 100))
              : 0;

          return (
            <div key={agent.id} className="card">
              <div className="agent-header">
                <h2 className="agent-name">{agent.name}</h2>
                <span className="agent-id">{agent.id}</span>
              </div>
              <div className="agent-capacity">
                {agent.remainingPoints} of {agent.capacityPoints} pts remaining (
                {agent.usedPoints} used)
              </div>
              <div className="capacity-bar" aria-hidden="true">
                <div className="capacity-fill" style={{ width: `${usedPct}%` }} />
              </div>
              <div className="skill-list">
                {agent.skills.map((item) => (
                  <span key={item} className="badge badge-skill">
                    {item}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <div className="main-layout">
        <section className="card" aria-label="Request queue">
          <div className="section-header">
            <h2 className="section-title">Requests</h2>
            <span className="queue-count">
              Showing {filteredRequests.length} of {requests.length}
            </span>
          </div>

          <div className="filters">
            <div className="filter-group">
              <label htmlFor="priority-filter" className="filter-label">
                Priority
              </label>
              <select
                id="priority-filter"
                className="select"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">All priorities</option>
                <option value="1">P1 · High</option>
                <option value="2">P2 · Medium</option>
                <option value="3">P3 · Low</option>
              </select>
            </div>

            <div className="filter-group">
              <label htmlFor="assignment-filter" className="filter-label">
                Assignment
              </label>
              <select
                id="assignment-filter"
                className="select"
                value={assignmentFilter}
                onChange={(e) => setAssignmentFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="assigned">Assigned</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="empty-state">
              No requests match the selected filters.
            </div>
          ) : (
            <table className="queue-table">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Priority</th>
                  <th>Skill</th>
                  <th>Effort</th>
                  <th>Assignment / Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.map((req) => {
                  const agentName = req.assignedAgentId
                    ? agentNameById.get(req.assignedAgentId)
                    : null;

                  return (
                    <tr key={req.id}>
                      <td data-label="Request">
                        <div className="req-id">{req.id}</div>
                        <div className="req-title">{req.title}</div>
                        <div className="req-meta">{formatCreatedAt(req.createdAt)}</div>
                      </td>
                      <td data-label="Priority">
                        <span className={`badge badge-p${req.priority}`}>
                          {PRIORITY_LABELS[req.priority]}
                        </span>
                      </td>
                      <td data-label="Skill">
                        <span className="badge badge-skill">{req.skill}</span>
                      </td>
                      <td data-label="Effort">
                        {req.effortPoints} {req.effortPoints === 1 ? "pt" : "pts"}
                      </td>
                      <td data-label="Assignment">
                        {req.assignedAgentId ? (
                          <span className="badge badge-assigned">
                            {agentName
                              ? `${agentName} (${req.assignedAgentId})`
                              : req.assignedAgentId}
                          </span>
                        ) : req.unassignedReason ? (
                          <span
                            className="badge badge-unassigned-reason"
                            title={req.unassignedReason}
                          >
                            {REASON_LABELS[req.unassignedReason]}
                          </span>
                        ) : (
                          <span className="badge badge-pending">Unassigned</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <aside className="card" aria-label="Add request">
          <div className="section-header">
            <h2 className="section-title">New request</h2>
          </div>

          <form className="form-stack" onSubmit={handleCreateRequest} noValidate>
            <div className="field">
              <label htmlFor="request-title" className="field-label">
                Title
              </label>
              <input
                id="request-title"
                type="text"
                className="input"
                placeholder="e.g. Webhook timeout investigation"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                disabled={isSubmitting}
              />
              <span className="field-hint">3–120 characters</span>
            </div>

            <div className="field">
              <label htmlFor="request-priority" className="field-label">
                Priority
              </label>
              <select
                id="request-priority"
                className="select"
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value) as Priority)}
                disabled={isSubmitting}
              >
                <option value={1}>1 — High</option>
                <option value={2}>2 — Medium</option>
                <option value={3}>3 — Low</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="request-skill" className="field-label">
                Required skill
              </label>
              <select
                id="request-skill"
                className="select"
                value={skill}
                onChange={(e) => setSkill(e.target.value as Skill)}
                disabled={isSubmitting}
              >
                {VALID_SKILLS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="request-effort" className="field-label">
                Effort points
              </label>
              <select
                id="request-effort"
                className="select"
                value={effortPoints}
                onChange={(e) => setEffortPoints(Number(e.target.value))}
                disabled={isSubmitting}
              >
                {[1, 2, 3, 4, 5].map((pts) => (
                  <option key={pts} value={pts}>
                    {pts} {pts === 1 ? "point" : "points"}
                  </option>
                ))}
              </select>
            </div>

            {formError && (
              <div role="alert" className="field-error">
                {formError}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Adding request..." : "Add request"}
            </button>
          </form>
        </aside>
      </div>
    </main>
  );
}
