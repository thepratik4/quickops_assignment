# QuickOps Queue

A Next.js + TypeScript operational request triage and deterministic assignment application backed by local SQLite persistence.

## Setup and Run

Prerequisites: Node.js 22+ (uses built-in `node:sqlite`) and npm.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first run, the app initializes a local SQLite database at `data/quickops.db` and seeds it from `seed.json`.

### Other Commands

- `npm test` — run unit and persistence tests (Vitest)
- `npm run typecheck` — run TypeScript type checking
- `npm run build` — create a production build
- `npm start` — run the production server

## API Endpoints

- `GET /api/agents` — returns all agents along with `usedPoints` and `remainingPoints`.
- `GET /api/requests` — returns all requests sorted by priority ascending, `createdAt` ascending, then `id` ascending. Supports optional `priority` (`1`, `2`, `3`, `all`) and `assignment` (`all`, `assigned`, `unassigned`) query parameters.
- `POST /api/requests` — validates and creates a new request (`title` 3–120 chars, `priority` 1–3, `skill` in `api | ui | data | security`, `effortPoints` 1–5) with a server-generated `id` and UTC `createdAt`. Returns `201` on success or `400` on invalid/malformed input.
- `POST /api/assign` — runs the deterministic assignment pass inside a SQLite transaction and returns `{ assignedCount, unassignedIds, assignments, unassigned }`.

## Design Notes

### Data Model

The SQLite database (`data/quickops.db`) stores three tables:

- `agents`: `id`, `name`, `skills` (JSON array), `capacity_points`
- `requests`: `id`, `title`, `priority`, `created_at`, `skill`, `effort_points`, `assigned_agent_id`, `unassigned_reason`
- `meta`: tracks `seeded = true` so `seed.json` is only imported on first initialization and subsequent restarts preserve all created requests and assignments.

Agent `usedPoints` and `remainingPoints` are computed dynamically from assigned requests so capacity cannot drift out of sync with the request table.

### Assignment Algorithm

1. Compute each agent's remaining capacity by subtracting `effortPoints` for all already-assigned requests.
2. Select only requests where `assignedAgentId` is `null` and sort by `priority` ascending, `createdAt` ascending, then `id` ascending.
3. For each unassigned request:
   - Filter agents whose `skills` include the request's `skill`. If none match, record `no_matching_skill`.
   - Filter skilled agents to those with `remainingCapacity >= effortPoints`. If none qualify, record `no_capacity`.
   - Pick the eligible agent with the largest `(remainingCapacity - effortPoints)`, breaking ties by the lowest `agent.id`.
   - Update that agent's remaining capacity and assign the request.
4. Already-assigned requests are never modified, making repeated runs without new requests idempotent (`assignedCount: 0`).

### Assumptions

- **ID generation & tie-breaking**: New requests created via `POST /api/requests` receive sequential IDs (`R110`, `R111`, ...) after the highest numeric `R` suffix. Request and agent ID tie-breaking uses standard lexicographical string comparison.
- **Re-evaluating unassigned requests**: Unassigned requests keep `assignedAgentId = null` and are re-checked on future assignment runs without altering any existing assignments.
- **Validation**: `POST /api/requests` expects strict integer types for `priority` and `effortPoints` and trims leading/trailing whitespace from `title` before checking the 3–120 character length rule.

### Improvement With More Time

With more time, I would add Playwright end-to-end tests covering the full browser flow (filtering, creating requests, running assignment, and narrow-screen layout), plus optional capacity/unassign controls for coordinators when priorities change.
