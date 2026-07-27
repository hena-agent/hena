# Hena — `@hena-dev/db` Specification

> Status: v1 package specification, produced from the db design interview (2026-07-27).
> Amends and supersedes §5 of the project spec where they differ (noted in §14).
> References studied: opencode (SQLite/drizzle, event-sourced v2 session domain) and
> pi (append-only JSONL tree, repository stores with in-memory twins).

`@hena-dev/db` is hena's persistence layer: one global SQLite database holding an
**event-sourced session domain** (authoritative durable event log + rebuildable
projections) alongside plain CRUD stores (projects, extension state, permissions),
plus a permission-restricted sidecar store for credentials.

## 1. Design Principles

- **The event log is the source of truth for sessions.** Transcript tables
  (messages/parts/markers/inbox) are deterministic projections of durable events and
  can always be rebuilt from the log.
- **Transcript projections are INSERT-only.** No store API exists that updates or
  deletes a transcript row within a live session. Edits, compaction, and revert are
  new events; reads are filtered projections.
- **Domain stores, SQL invisible.** Consumers (agent, server) see typed store methods.
  drizzle, drivers, and schema are internal to the package.
- **Async contract, sync execution.** All store methods return Promises; today they
  execute synchronously on built-in drivers. The contract survives a future
  network-capable driver without breaking changes.
- **Privacy follows through.** Secrets never enter the main DB or its backups; whole
  sessions and projects can be hard-deleted; no telemetry, ever.

## 2. Files, Paths, Isolation

| File | Purpose | Permissions |
|---|---|---|
| `<data>/hena.db` (+ `-wal`, `-shm`) | Main database | default |
| `<data>/auth.db` | Credential sidecar (separate SQLite file) | `0600`, dir `0700` |
| `<data>/backups/hena-<n>.db` | Pre-migration snapshots (keep newest 2) | default |

- `<data>` resolution: `HENA_DATA_DIR` env override, else `XDG_DATA_HOME ||
  ~/.local/share` + `/hena` on macOS and Linux, `%LOCALAPPDATA%\hena` on Windows.
  XDG-style applies on macOS too (CLI-tool convention; desktop shares it).
- **Channel isolation:** non-release builds use `hena-<channel>.db` / `auth-<channel>.db`
  (e.g. `hena-dev.db`) so development never touches real session data.
- `:memory:` is a first-class target for both files: the factory accepts explicit
  paths or `:memory:`, which is how tests and ephemeral runs operate. Every store
  runs identical logic in memory and on disk (no separate in-memory implementations).

## 3. Runtime, Drivers, Concurrency

- **Driver split via package.json `imports` map:**

  ```jsonc
  "imports": {
    "#sqlite": {
      "bun": "./dist/sqlite/bun.js",   // bun:sqlite
      "node": "./dist/sqlite/node.js", // node:sqlite (DatabaseSync, Node >= 22.5)
      "default": "./dist/sqlite/bun.js"
    }
  }
  ```

  Zero native/npm driver dependencies. Adapters are micro-thin (construct driver,
  hand to drizzle). drizzle adapters: `drizzle-orm/bun-sqlite`, `drizzle-orm/node-sqlite`.
- **Pragmas on open:** `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000`,
  `foreign_keys=ON`, `auto_vacuum=INCREMENTAL` (set at DB creation), passive WAL
  checkpoint on open.
- **Concurrent multi-process access is supported** (e.g. `hena run` while a server
  owns other sessions): WAL + busy_timeout + `BEGIN IMMEDIATE` for every write
  transaction + an in-process async write mutex. No cross-process DB lockfile; no
  session leases in v1 (process topology is a higher-layer concern).
- Durability stance: `synchronous=NORMAL` under WAL (standard tradeoff; at most the
  last commit is lost on power failure, never corruption).

## 4. Public API Shape

Factory + per-domain stores. Nothing else is exported (no drizzle handle, no schema).

```ts
interface HenaDb {
  events: EventStore;          // publish/read durable session events
  sessions: SessionStore;      // create/fork/list/archive/delete, aggregates
  transcript: TranscriptStore; // read models: full log + context projection
  inbox: InboxStore;           // pending queued/steer inputs (projection reads)
  blobs: BlobStore;            // content-addressed large payloads
  state: StateStore;           // extension KV (global/project/session scopes)
  projects: ProjectStore;      // path-scoped projects + trust (CRUD)
  permissions: PermissionStore;// persisted allow rules (CRUD)
  auth: AuthStore;             // credential sidecar (CRUD)
  admin: AdminStore;           // rebuild, vacuum, integrity, backups
  close(): Promise<void>;
}

function openDb(options?: {
  dataDir?: string;            // default: resolved per §2
  dbPath?: string;             // explicit override or ":memory:"
  authDbPath?: string;         // explicit override or ":memory:"
  channel?: string;            // filename suffix, default "release" = none
}): Promise<HenaDb>;           // runs migrations before resolving
```

- All methods async. All inputs/outputs are plain typed objects (drizzle-inferred row
  types re-exported as `Session`, `Message`, `Part`, `Marker`, …).
- Typed errors: `DbError` union — `MigrationFromNewerVersion`, `ValueTooLarge`,
  `NotFound`, `InvalidEvent`, `Busy`. No untyped throws across the boundary.
- Compound operations that must be atomic are dedicated store methods; there is no
  public transaction combinator.

## 5. Identifiers and Ordering

- **Typed, time-sortable string IDs:** `<prefix>_<ulid>` (lowercase Crockford ULID:
  48-bit ms timestamp + 80-bit randomness, monotonic within a process).
  Prefixes: `ses_`, `msg_`, `prt_`, `inp_`, `prj_`, `per_`. Events use their integer
  global id, blobs use their sha256 hash.
- **Integer sequences are the ordering authority**, allocated inside the write
  transaction: `events.seq` per session, `messages.seq` per session, `parts.seq` per
  message. IDs are identity + debuggability only; nothing orders by ID.

## 6. Event Log (Session Domain)

### 6.1 Tables

```
events       id INTEGER PK AUTOINCREMENT      -- global firehose cursor (SSE Last-Event-ID)
             session_id TEXT NOT NULL
             seq INTEGER NOT NULL             -- per-session, gapless from 1
             type TEXT NOT NULL               -- versioned, e.g. "part.created.v1"
             payload TEXT NOT NULL            -- JSON, Zod-validated on publish
             created_at INTEGER NOT NULL      -- epoch ms
             UNIQUE(session_id, seq); INDEX(session_id, id)

event_heads  session_id TEXT PK, next_seq INTEGER NOT NULL
```

### 6.2 Publish semantics

`events.publish(sessionId, input | input[])` runs one `BEGIN IMMEDIATE` transaction:
validate payload(s) against the type's Zod schema → allocate seq(s) from
`event_heads` → insert event row(s) → run built-in projectors → commit. Returns
`{ id, seq }[]`. Projector failure aborts the whole transaction (log and projections
can never diverge).

`events.read({ afterId?, sessionId?, afterSeq?, limit })` serves per-session replay
and the global firehose (server SSE resume reads `afterId` = `Last-Event-ID`).

### 6.3 Vocabulary (v1)

All types are versioned; a type's schema is frozen once shipped — changes mint `.v2`
and projectors handle both. Defined and exported (Zod v4) by db; agent builds its
live-only event vocabulary (deltas, diagnostics) on top, outside db.

| Type | Payload (sketch) | Projection effect |
|---|---|---|
| `session.created.v1` | projectId, kind `root\|fork\|subagent`, parentSessionId?, forkedAtMessageId?, title?, model? | insert `sessions` |
| `session.titled.v1` | title | update `sessions.title` |
| `session.model-changed.v1` | model | update `sessions.model` |
| `session.archived.v1` / `session.unarchived.v1` | — | toggle `sessions.archived` |
| `run.started.v1` | runId | `sessions.status = running` |
| `run.finished.v1` | runId, outcome `completed\|aborted\|error` | `sessions.status = idle` |
| `usage.recorded.v1` | runId, tokens {input, output, reasoning?, cached?}, costUsd? | add to `sessions` aggregates |
| `message.created.v1` | messageId, role | insert `messages` (allocates seq) |
| `part.created.v1` | partId, messageId, type, callId?, payload, blobRefs? | insert `parts` (+ `part_blobs`) |
| `input.queued.v1` | inputId, delivery `queue\|steer`, message payload | insert `inbox` |
| `input.promoted.v1` | inputId | mark `inbox` row promoted |
| `compaction.recorded.v1` | summary, firstKeptMessageId, tokensBefore? | insert `markers` |
| `revert.marked.v1` | afterMessageId | insert `markers` |
| `revert.cleared.v1` | — | insert `markers` |
| `custom.entry.v1` | extensionId, partType, payload, includeInContext | insert `messages(role=custom)` + `parts` |

- **Generic custom channel:** extensions never register projectors or event types.
  `custom.entry.v1` is their only durable write, handled by a built-in projector;
  `partType` is namespaced (`<extension>/<type>`) and rendered via declarative part
  renderers. `includeInContext=false` entries are stored but excluded from the LLM
  projection (pi's custom vs custom_message distinction).
- Session status is derived state: a crash mid-run leaves `running` until the next
  `run.*` event; rebuilds reproduce identical state by construction.

### 6.4 Projector discipline

Projectors live inside db, are registered statically, and must be **pure functions of
(event, current projection state)** — no wall clock, no randomness, no I/O beyond the
transaction. This is what makes `admin.rebuild()` sound. Extension code never runs in
the projection path.

## 7. Projection Tables (Session Domain)

```
sessions    id PK, project_id → projects, parent_session_id NULL (ON DELETE SET NULL),
            kind, forked_at_message_id NULL, title, model, status, archived,
            input_tokens, output_tokens, cost_usd, created_at, updated_at

messages    id PK, session_id, seq, role (user|assistant|system|custom), created_at
            UNIQUE(session_id, seq)

parts       id PK, message_id, session_id, seq, type, call_id NULL,
            payload TEXT (JSON), created_at
            UNIQUE(message_id, seq); INDEX(call_id); INDEX(session_id)

markers     id PK, session_id, event_id, kind (compaction|revert|revert-clear),
            payload TEXT (JSON), created_at

inbox       input_id PK, session_id, delivery, payload TEXT,
            queued_event_id, promoted_event_id NULL
            INDEX(session_id) WHERE promoted_event_id IS NULL

part_blobs  part_id, blob_hash, PK(part_id, blob_hash)   -- reference tracking for GC
```

- `parts.payload` is opaque JSON. Well-known part types (`text`, `reasoning`,
  `tool-call`, `tool-result`, `file`) have Zod schemas validated at publish; unknown
  (extension) types pass through untouched. `call_id` is the only promoted payload
  field (indexed tool-call↔tool-result pairing).
- `markers` is a projection of marker events (not an independently writable table).

## 8. Read Models

Both live in db; marker semantics exist in exactly one place.

- `transcript.getFull(sessionId, { cursor?, limit? })` — the complete log for
  UI/audit: all messages/parts in seq order plus markers, so clients can render
  compacted/reverted ranges dimmed. Cursor = `messages.seq`.
- `transcript.getContext(sessionId)` — the LLM baseline projection:
  1. Apply the latest `compaction` marker: emit its summary, then messages with
     `seq >= firstKeptMessageId`'s seq.
  2. Apply revert markers: hide messages created after `afterMessageId` **and before
     the marker's event** (comparison via message-creation event id ≤ marker
     event_id); messages appended after the marker remain visible. `revert-clear`
     cancels prior revert markers.
  3. Exclude `custom` entries with `includeInContext=false`; exclude inbox.
  Agent layers extension `ctx.context.transform` waterfalls on top of this baseline.
- `inbox.pending(sessionId)` — queued/steer inputs awaiting promotion, in queue order.

## 9. Fork and Subagent Semantics

- **Copy-on-fork, realized as event copy.** `sessions.fork(sessionId, atMessageId)`
  in one transaction:
  1. Read parent transcript events (`message.created`, `part.created`,
     `compaction.recorded`, `custom.entry`) up to the boundary, with revert-hidden
     ranges excluded (revert applied at copy time; revert markers not copied).
  2. Publish into a new aggregate: `session.created.v1` (kind `fork`,
     parentSessionId, forkedAtMessageId) followed by the copied events with fresh
     entity IDs and renumbered seqs — projections materialize via the normal
     projector path, so the child's log remains authoritative and rebuildable.
  3. Copy session-scoped `extension_state` rows to the new session id (todo lists
     etc. survive forking).
- Run/usage/input events are not copied; child aggregates start at zero.
- Subagents (`kind=subagent`) are new sessions with `parentSessionId` and no copied
  history.

## 10. Blobs

- **Tiered storage:** part payload content under **64 KiB** stays inline in the part
  JSON; larger content goes to a content-addressed table, with the part payload
  storing `{ blob: { hash, mime, size } }` and `part_blobs` tracking the reference.

  ```
  blobs  hash TEXT PK (sha256 hex), bytes BLOB, mime TEXT, size INTEGER, created_at
  ```

- Dedup is free (same hash = one row). `blobs.get(hash)` / `blobs.put(bytes, mime)`.
- GC: after aggregate deletion, delete blobs with no remaining `part_blobs`
  references (same transaction).

## 11. Extension State (`ctx.state` backing)

```
extension_state  extension_id, scope_kind (global|project|session), scope_id ('' for global),
                 key, value TEXT (JSON), updated_at
                 PK(extension_id, scope_kind, scope_id, key)
```

- API: `get`, `set`, `delete`, `list` (returns keys) per `(extensionId, scope)`.
- **Guardrails:** serialized value cap **1 MiB** → typed `ValueTooLarge` error; the
  state store is not a blob cache.
- Session/project deletion removes matching scope rows in the same transaction; fork
  copies session-scope rows (§9).
- Concurrency: last-write-wins, documented. No atomic `update(fn)` in v1 (deferred;
  would require optimistic version-retry machinery).

## 12. CRUD Stores

- **projects** — `id PK, path UNIQUE (normalized realpath), trust
  (trusted|untrusted|undecided), created_at, updated_at`. `forget(projectId)`
  hard-deletes the project, its sessions (full aggregates, §13), state, and rules.
- **permissions** — persisted "always allow" rules: `id PK, project_id NULL
  (NULL = global), tool, pattern NULL, created_at`. Pure storage; policy evaluation
  lives in the permissions extension.
- **auth (sidecar `auth.db`)** — `provider_id PK, kind (api|oauth|wellknown),
  payload TEXT (JSON), updated_at`, plus its own migration journal. File created
  `0600`. Same driver/drizzle/migration machinery as the main DB; opened lazily on
  first auth access. Main DB and its backups never contain secrets; the sidecar is
  excluded from backup copying (tiny, low-risk migrations; refuse-newer still
  applies).

## 13. Deletion, Growth, Maintenance

- **Hard aggregate delete** (`sessions.delete(id)`): one immediate transaction
  removing events, event_heads, messages, parts, part_blobs, markers, inbox,
  session-scoped extension_state, and the sessions row; then orphaned-blob sweep.
  Child sessions survive (they own copies); their `parent_session_id` nulls via FK.
- `archived` flag hides without deleting. No time-based auto-pruning, ever.
- `auto_vacuum=INCREMENTAL`; `admin.vacuum()` runs `incremental_vacuum` (invoked
  opportunistically after large deletes and exposed for CLI use).
- `admin.rebuild({ sessionId? })`: truncate projection scope, replay events through
  projectors in seq order. Recovery tool and projector-bugfix path.
- `admin.integrityCheck()`: `PRAGMA quick_check` + per-session gapless-seq assertion.

## 14. Migrations

- **Mechanism (dev-time kit → TS modules):** drizzle-kit runs only at development
  time against the schema; a generator script renders emitted SQL into TS migration
  modules `{ id, up(tx) }` statically imported by a tiny runner — migrations ride
  along in bundles and `bun build --compile` binaries with no filesystem assets.
- Journal table `migrations(id TEXT PK, completed_at INTEGER)`. Fresh DBs take a
  fast path: apply the current full-schema snapshot, mark all migrations complete.
- **Refuse-newer:** journal rows with IDs unknown to the running binary → typed
  `MigrationFromNewerVersion` error with a clear message; the process must not
  proceed against a newer schema.
- **Backup-before-migrate:** when pending migrations exist on a non-fresh main DB:
  `wal_checkpoint(TRUNCATE)` → file-copy to `backups/hena-<timestamp>.db` → run
  each migration in its own transaction. Keep the newest 2 backups, delete older.
- Runs automatically inside `openDb()` under the write mutex; zero-config per the
  project spec.
- Spec deltas vs project spec §5: `auth` moves to the 0600 sidecar file (was: table
  in the global DB); `markers` is a projection of marker events (was: directly
  written table); `events`, `event_heads`, `inbox`, `blobs`, `part_blobs` are added.

## 15. Streaming Persistence Contract

- **Boundary writes only.** Deltas are live-only agent events and never touch db.
  A `part.created.v1` event is published exactly once per part, fully formed, at the
  part boundary (tool-call and tool-result are separate parts).
- Abort: the loop finalizes accumulated partial text and publishes it as a normal
  part before `run.finished.v1 (aborted)` — partial transcripts persist per §3.1 of
  the project spec.
- Hard crash: the in-flight part is lost; the log stays consistent; queued inputs
  survive in the durable inbox; a stale `running` status is superseded by the next
  run's events.

## 16. Package Layout

Repo rules apply: no comments in source, 100-line max per source file — the package
is many small files by construction.

```
packages/db/
  package.json            # imports: #sqlite conditional map; deps: drizzle-orm, zod
  script/                 # dev-time migration generation (drizzle-kit wrapper)
  src/
    index.ts              # openDb + public types/errors
    paths.ts              # data-dir resolution, channel suffix
    connect.ts            # open, pragmas, write mutex
    ids.ts                # prefixed ULIDs
    errors.ts
    sqlite/bun.ts         # bun:sqlite adapter (thin)
    sqlite/node.ts        # node:sqlite adapter (thin, coverage-excluded)
    schema/*.ts           # drizzle tables, one domain per file
    events/types/*.ts     # versioned Zod event schemas
    events/{publish,read}.ts
    projectors/*.ts       # one projector per domain
    stores/*.ts           # sessions, transcript, inbox, blobs, state, projects,
                          # permissions, auth, admin
    migrate/{runner,journal,backup}.ts
    migrate/migrations/*.ts
    test-support/         # scripted event fixtures, temp-db helpers (coverage-excluded)
```

Dependencies: `drizzle-orm`, `zod` (runtime); `drizzle-kit` (dev). No AI SDK, no HTTP,
no extension awareness. The build script must emit the `sqlite/*` subpath files in
addition to `index.ts` (multi-entry `bun build`).

## 17. Testing

- All tests run against `:memory:` or temp-file DBs via `openDb`; no mocks of the
  store layer.
- **Projector determinism:** scripted event sequences → snapshot projection tables →
  `admin.rebuild()` → deep-equal. Same sequences replayed twice must be identical.
- **Contract tests per store**, including: fork event-copy with revert-applied
  boundaries and state copy; context projection across compaction/revert/custom
  matrices; inbox queue/promote lifecycle; blob tiering threshold and GC; state cap
  errors and scope cascades; hard-delete leaves zero rows for the aggregate.
- **Migration tests:** fixture DBs at old schema versions upgrade cleanly;
  refuse-newer triggers on synthetic future journal rows; backup files appear and
  rotate (keep 2).
- **Concurrency:** two connections to one temp file publishing in parallel — no lost
  events, gapless seqs, busy_timeout honored.
- **Driver split:** bun path covered by the normal suite (100% thresholds);
  `sqlite/node.ts` is coverage-excluded and exercised by a `HENA_NODE_SMOKE`-gated
  test spawning a real `node` child that opens, migrates, writes, and reads a temp
  DB (CI provides node; mirrors the existing `HENA_E2E` live-test pattern).

## 18. Non-Goals (v1)

- Cross-device sync, event ownership/claims, and multi-writer session leases.
- Aggregate snapshots (per-session event volumes don't need them).
- Extension-registered projectors or extension-defined durable event types.
- Atomic `update(fn)` for extension state (last-write-wins documented instead).
- Encryption at rest and OS keychain integration.
- TTL/auto-pruning of history.
- A `todo` table (the todo extension uses `ctx.state.session`).

## 19. Decision Log

| # | Topic | Decision |
|---|---|---|
| 1 | Public API | Per-domain stores, drizzle internal, `:memory:` factory |
| 2 | Sync/async | Async API over synchronous built-in drivers |
| 3 | Driver split | `#sqlite` imports map: bun:sqlite / node:sqlite, zero native deps |
| 4 | Multi-process | Concurrent-safe: WAL, busy_timeout 5000, BEGIN IMMEDIATE, in-process mutex |
| 5 | Fork | Copy-on-fork via event copy into a new aggregate; parentSessionId provenance |
| 6 | IDs/ordering | Prefixed sortable ULIDs for identity; integer seqs are ordering authority |
| 7 | Streaming | Boundary writes; INSERT-only parts; abort persists partials |
| 8 | Projections | db owns both read models (full transcript + context projection) |
| 9 | Migration mechanism | Dev-time drizzle-kit → generated TS modules; journal + fresh-DB fast path |
| 10 | Migration safety | Refuse-on-newer + pre-migration backup (keep 2) |
| 11 | Credentials | Sidecar `auth.db`, 0600, same machinery; main DB secret-free |
| 12 | Extension state | Guardrailed KV: 1 MiB cap, list=keys, fork copies session scope, cascades |
| 13 | Part payloads | Opaque JSON + promoted indexed `call_id`; Zod for known types, pass-through unknown |
| 14 | Blobs | Inline < 64 KiB; content-addressed `blobs` table above; ref-tracked GC |
| 15 | Write path | **Event-sourced session domain** (user decision, upgraded from passive store) |
| 16 | ES scope | Session domain only; projects/state/permissions/auth stay CRUD |
| 17 | Source of truth | Event log authoritative; deterministic projectors; `admin.rebuild()` |
| 18 | Vocabulary | db-owned versioned event types; generic `custom.entry.v1` channel for extensions |
| 19 | Sequencing | Global AUTOINCREMENT id (SSE cursor) + per-session gapless seq |
| 20 | Deletion/growth | Hard aggregate delete + archive flag + incremental vacuum; no TTL |
| 21 | Paths | XDG everywhere + channel-suffixed filenames + HENA_DATA_DIR/:memory: overrides |
| 22 | Node testing | Thin coverage-excluded node adapter + env-gated spawned-node smoke test |
| 23 | Prompt inbox | Durable: input.queued/input.promoted events + pending-inbox projection |
