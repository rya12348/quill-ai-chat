import type { MiddlewareHandler } from 'hono'

import type { AgentInfo, AgentStep, AgentTool, AnalysisInfo, BuildInfo, CanvasInfo, Conversation, Message, Project, ProofCheck, ProofInfo, ResearchClaim, ResearchInfo, Source, TeamInfo } from '../shared/types'
import { PLAN_LIMIT, normalizeWorkspace, type PlanItem, type WorkspaceFile } from '../shared/workspace'
import type { AppContext } from './env'

// Schema lives with the Worker: D1 has no migration tool on Freebuff Sites, so
// tables are created on the first request of each isolate. Add new statements
// at the end; never edit existing ones in place once deployed.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    owner_sub TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    model TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS conversations_owner ON conversations(owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    model TEXT,
    interrupted INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS messages_conversation ON messages(owner_sub, conversation_id, created_at)`,
  // The daily usage count: replies generated per owner per day.
  `CREATE INDEX IF NOT EXISTS messages_owner_role_created ON messages(owner_sub, role, created_at)`,
  // Reasoning is optional and kept separate so old message rows need no migration.
  `CREATE TABLE IF NOT EXISTS message_reasoning (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    duration_ms INTEGER,
    created_at INTEGER NOT NULL
  )`,
  // Search results are optional and kept separate for the same reason.
  `CREATE TABLE IF NOT EXISTS message_sources (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS message_feedback (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    rating TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    owner_sub TEXT PRIMARY KEY,
    instructions TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  // One live share per conversation. The token is the only thing the public
  // route accepts; the raw conversation id never appears in a share URL.
  `CREATE TABLE IF NOT EXISTS conversation_shares (
    token TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL UNIQUE,
    owner_sub TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS conversation_shares_owner ON conversation_shares(owner_sub, conversation_id)`,
  // Older turns are folded into a rolling summary once they fall outside the
  // verbatim context window. covered_through is the timestamp of the newest
  // message already folded in, so each update only processes new old turns.
  `CREATE TABLE IF NOT EXISTS conversation_summaries (
    conversation_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    summary TEXT NOT NULL,
    covered_through INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS conversation_summaries_owner ON conversation_summaries(owner_sub)`,
  // A chat can carry one emoji reaction. Kept separate so existing
  // conversation rows need no schema migration.
  `CREATE TABLE IF NOT EXISTS conversation_reactions (
    conversation_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    reaction TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS conversation_reactions_owner ON conversation_reactions(owner_sub)`,
  // Pinning is a library preference, not a property of the artifact, so a pin
  // never rewrites the reply or its generated content.
  `CREATE TABLE IF NOT EXISTS pinned_artifacts (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS pinned_artifacts_owner ON pinned_artifacts(owner_sub, created_at DESC)`,
  // Per-project instructions are kept apart from the project row so an edit
  // never touches its id, name or membership.
  `CREATE TABLE IF NOT EXISTS project_settings (
    project_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  // Projects group conversations without changing the conversation rows. The
  // join table keeps one chat in at most one project and survives schema
  // creation on existing deployments.
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS project_conversations (
    conversation_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS project_conversations_project ON project_conversations(owner_sub, project_id)`,
  // Provider health outlives an isolate: the last known result drives the model
  // picker on a fresh load, and next_probe_at is the persisted backoff so a
  // failing provider is not hammered after a restart.
  `CREATE TABLE IF NOT EXISTS provider_health (
    owner_sub TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unknown',
    last_success_at INTEGER,
    last_failure_at INTEGER,
    last_error TEXT,
    last_error_code TEXT,
    latency_ms INTEGER,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    last_checked_at INTEGER,
    next_probe_at INTEGER,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, provider_id)
  )`,
  // The team's check is optional, like reasoning and sources, so existing
  // messages need no column migration.
  `CREATE TABLE IF NOT EXISTS message_team (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // Proof keeps the user-visible check list and, while code is being checked
  // in the browser, the pending run job. Like reasoning and sources it is
  // optional, so existing message rows need no migration.
  `CREATE TABLE IF NOT EXISTS message_proof (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // One row per finished proof, for measured routing later. No message text.
  `CREATE TABLE IF NOT EXISTS proof_runs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    kind TEXT NOT NULL,
    outcome TEXT NOT NULL,
    models TEXT NOT NULL,
    checks TEXT NOT NULL,
    mutants_killed INTEGER NOT NULL DEFAULT 0,
    mutants_total INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 1,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS proof_runs_owner ON proof_runs(owner_sub, created_at DESC)`,
  // Verified artifacts and check recipes. Per owner: retrieving another
  // person's answer would leak their conversation.
  `CREATE TABLE IF NOT EXISTS proof_library (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    signature TEXT NOT NULL,
    kind TEXT NOT NULL,
    content TEXT NOT NULL,
    successes INTEGER NOT NULL DEFAULT 1,
    failures INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS proof_library_owner ON proof_library(owner_sub, kind, updated_at DESC)`,
  // Attachment bytes live in R2; this row keeps the metadata and the object
  // key. data remains as a legacy/read fallback until the background migration
  // has copied an older row, then it is blanked.
  `CREATE TABLE IF NOT EXISTS message_attachments (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    conversation_id TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    kind TEXT NOT NULL,
    data TEXT NOT NULL,
    r2_key TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS message_attachments_message ON message_attachments(owner_sub, message_id, position)`,
  `CREATE INDEX IF NOT EXISTS message_attachments_conversation ON message_attachments(owner_sub, conversation_id)`,
  // Research keeps the citations, claims and source order beside the reply.
  `CREATE TABLE IF NOT EXISTS message_research (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS message_research_owner_created ON message_research(owner_sub, created_at DESC)`,
  // One row per finished research run, for limits and measurement. No question
  // or report text is stored here.
  `CREATE TABLE IF NOT EXISTS research_runs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    outcome TEXT NOT NULL,
    sources INTEGER NOT NULL DEFAULT 0,
    supported INTEGER NOT NULL DEFAULT 0,
    single_source INTEGER NOT NULL DEFAULT 0,
    unsupported INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    models TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS research_runs_owner ON research_runs(owner_sub, created_at DESC)`,
  // Analyze keeps the code and browser-run output beside the reply. The job
  // lives here only while the sandbox is running; the result replaces it.
  `CREATE TABLE IF NOT EXISTS message_analysis (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS message_analysis_owner_created ON message_analysis(owner_sub, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS message_build (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS message_build_owner_created ON message_build(owner_sub, created_at DESC)`,
  // Canvas keeps a generated deck or quiz beside the reply.
  `CREATE TABLE IF NOT EXISTS message_canvas (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS message_canvas_owner_created ON message_canvas(owner_sub, created_at DESC)`,
  // A live-site build gets a public capability token so its sandboxed iframe
  // can load without exposing the signed-in app's cookies to the proxy.
  `CREATE TABLE IF NOT EXISTS build_embeds (
    token TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    url TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS build_embeds_owner ON build_embeds(owner_sub, created_at DESC)`,
  // Smart Review keeps one schedule row per saved flashcard. The card text
  // stays in message_canvas; this table only maps a stable message/card index
  // to its next due date. No model call is involved in scheduling.
  `CREATE TABLE IF NOT EXISTS canvas_reviews (
    owner_sub TEXT NOT NULL,
    message_id TEXT NOT NULL,
    card_index INTEGER NOT NULL,
    due_at INTEGER NOT NULL,
    interval_days REAL NOT NULL DEFAULT 0,
    ease REAL NOT NULL DEFAULT 2.5,
    repetitions INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    last_rating TEXT,
    last_reviewed_at INTEGER,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, message_id, card_index)
  )`,
  `CREATE INDEX IF NOT EXISTS canvas_reviews_owner_due ON canvas_reviews(owner_sub, due_at)`,
  // Private lane keys for one blended reply, so a later helpful/not-helpful
  // rating can be attributed to the models that actually contributed. No
  // prompt or answer text is stored here.
  `CREATE TABLE IF NOT EXISTS message_lane_routes (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS message_lane_routes_owner ON message_lane_routes(owner_sub, created_at DESC)`,
  // One row per Agent reply: the plan, each step's outcome and the run's
  // receipt. Artifacts stay in their own tables beside the same message.
  `CREATE TABLE IF NOT EXISTS message_agent (
    message_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS message_agent_owner_created ON message_agent(owner_sub, created_at DESC)`,
  // Public live-room history. author_sub is only used for rate limiting and
  // account cleanup; the browser receives author_id instead. Messages expire
  // after thirty minutes and are purged on room reads and writes.
  `CREATE TABLE IF NOT EXISTS room_messages (
    id TEXT PRIMARY KEY,
    room TEXT NOT NULL,
    author_sub TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS room_messages_room_created ON room_messages(room, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS room_messages_author_created ON room_messages(author_sub, room, created_at DESC)`,
  // One reaction per person per room message. Room messages expire, so their
  // reactions are removed by the same retention sweep.
  `CREATE TABLE IF NOT EXISTS room_message_reactions (
    message_id TEXT NOT NULL,
    room TEXT NOT NULL,
    author_sub TEXT NOT NULL,
    reaction TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (message_id, author_sub)
  )`,
  `CREATE INDEX IF NOT EXISTS room_message_reactions_room ON room_message_reactions(room, message_id)`,
  // Room media uses the same short retention as its message. Bytes live in R2
  // so a private room's images still require the room access check without
  // spending D1's row/value budget.
  `CREATE TABLE IF NOT EXISTS room_message_attachments (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    room TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    kind TEXT NOT NULL,
    data TEXT NOT NULL,
    r2_key TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS room_message_attachments_message ON room_message_attachments(room, message_id, position)`,
  `CREATE INDEX IF NOT EXISTS room_message_attachments_created ON room_message_attachments(room, created_at)`,
  `CREATE INDEX IF NOT EXISTS room_message_attachments_owner_created ON room_message_attachments(owner_sub, created_at)`,
  `CREATE INDEX IF NOT EXISTS room_message_attachments_expiry ON room_message_attachments(created_at)`,
  `CREATE INDEX IF NOT EXISTS room_messages_expiry ON room_messages(created_at)`,
  // Humanizer usage only. The pasted draft and the rewrite are never stored;
  // these rows exist to enforce the per-user daily cap and cooldown.
  `CREATE TABLE IF NOT EXISTS humanizer_runs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS humanizer_runs_owner_created ON humanizer_runs(owner_sub, created_at DESC)`,
  // A saved Browserbase profile per account. Contexts keep site cookies, so a
  // person signs into Gmail or Sheets once and later cloud browser sessions
  // start with that login still present.
  `CREATE TABLE IF NOT EXISTS browser_contexts (
    owner_sub TEXT PRIMARY KEY,
    context_id TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // One active cloud browser per account. The Worker holds the session id so
  // a browser tab never has to trust a client-supplied session.
  `CREATE TABLE IF NOT EXISTS browser_sessions (
    owner_sub TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    context_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Short-lived reservations used to cap concurrent cloud browsers without
  // letting two simultaneous starts race past the total limit. The row is
  // removed once the provider session is saved (or the start fails).
  `CREATE TABLE IF NOT EXISTS browser_session_slots (
    owner_sub TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS browser_session_slots_created ON browser_session_slots(created_at)`,
  // First-party email/password accounts. The browser keeps only a random
  // session token; only its SHA-256 hash is stored here.
  `CREATE TABLE IF NOT EXISTS auth_users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id, expires_at)`,
  `CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at)`,
  // Abuse protection for routes that can spend the owner's API credits or
  // create remote browser sessions. The key is a hash of the client address,
  // never a raw IP, and reset_at makes the window self-healing.
  `CREATE TABLE IF NOT EXISTS rate_limits (
    bucket TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS rate_limits_reset ON rate_limits(reset_at)`,
  // Aggregate first-party traffic. visitor_hash is a one-way hash of a random
  // browser id; raw addresses and query strings are never stored.
  // confirmed flips to 1 once the same browser loads a second page. A single
  // page load from a fresh id is what a scanner or a one-shot bot looks like,
  // so those rows are kept (for the beacon's own upsert) but never counted.
  `CREATE TABLE IF NOT EXISTS site_visits (
    day TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    path TEXT NOT NULL,
    hits INTEGER NOT NULL DEFAULT 1,
    last_seen INTEGER NOT NULL,
    confirmed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, visitor_hash, path)
  )`,
  `CREATE INDEX IF NOT EXISTS site_visits_day ON site_visits(day)`,
  // Guests are identified by a cookie, so deleting it used to create a fresh
  // allowance. This ledger keeps their daily spend against a hashed client
  // address instead; it is separate from message ownership, so shared networks
  // never share conversations. Add new statements at the end of SCHEMA.
  `CREATE TABLE IF NOT EXISTS guest_daily_usage (
    ip_hash TEXT NOT NULL,
    day_start INTEGER NOT NULL,
    replies INTEGER NOT NULL DEFAULT 0,
    research INTEGER NOT NULL DEFAULT 0,
    analyze INTEGER NOT NULL DEFAULT 0,
    build INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (ip_hash, day_start)
  )`,
  `CREATE INDEX IF NOT EXISTS guest_daily_usage_day ON guest_daily_usage(day_start)`,
  // Aggregate 5xx observations for the external monitor. Rows contain only the
  // route and status, never a user, query string or request body.
  `CREATE TABLE IF NOT EXISTS http_errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL,
    status INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS http_errors_created ON http_errors(created_at)`,
  // All-time unique counts and per-page rankings both look up visitor hashes.
  `CREATE INDEX IF NOT EXISTS site_visits_visitor ON site_visits(visitor_hash)`,
  // Diagnostics are pruned by age for every preview at once, so the prune is a
  // range seek on `at`. The token index answers a frame that reads its own
  // reports.
  `CREATE TABLE IF NOT EXISTS proxy_diagnostics (token TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, href TEXT NOT NULL, detail TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS proxy_diagnostics_token_at ON proxy_diagnostics(token, at)`,
  `CREATE INDEX IF NOT EXISTS proxy_diagnostics_at ON proxy_diagnostics(at)`,
  // Named chat rooms. The main room is seeded below and cannot be removed by
  // the app. Private rows keep only a PBKDF2 hash; the password itself is
  // never stored, logged or returned. room_access is the server-side unlock
  // grant used for snapshots, messages and realtime tickets.
  `CREATE TABLE IF NOT EXISTS chat_rooms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
    password_hash TEXT,
    created_by TEXT NOT NULL,
    invite_token TEXT,
    created_at INTEGER NOT NULL,
    last_active_at INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS chat_rooms_name ON chat_rooms(name COLLATE NOCASE)`,
  `CREATE INDEX IF NOT EXISTS chat_rooms_visibility_created ON chat_rooms(visibility, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS room_access (
    room_id TEXT NOT NULL,
    user_sub TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    invited INTEGER NOT NULL DEFAULT 0,
    invited_at INTEGER NOT NULL DEFAULT 0,
    invited_by TEXT,
    invite_seen INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (room_id, user_sub)
  )`,
  `CREATE INDEX IF NOT EXISTS room_access_user ON room_access(user_sub, created_at DESC)`,
  `INSERT OR IGNORE INTO chat_rooms (id, name, visibility, password_hash, created_by, created_at)
   VALUES ('general', 'General', 'public', NULL, 'system', 0)`,
  // The name other people see beside a room message. It is separate from the
  // account name so a guest or account holder can introduce themselves in
  // chat without changing their login identity.
  `CREATE TABLE IF NOT EXISTS room_profiles (
    user_sub TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // A room can give someone a local nickname without changing the name they
  // chose for every other room. The target can overwrite it by changing their
  // own chat name.
  `CREATE TABLE IF NOT EXISTS room_member_names (
    room_id TEXT NOT NULL,
    user_sub TEXT NOT NULL,
    display_name TEXT NOT NULL,
    set_by TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (room_id, user_sub)
  )`,
  `CREATE INDEX IF NOT EXISTS room_member_names_user ON room_member_names(user_sub)`,
  // One durable directory row per person who has used Ink. The public author
  // tag is the id people share; the private account subject never leaves the
  // server. last_seen_at powers the online indicator and the directory also
  // makes it possible to invite someone while they are offline.
  `CREATE TABLE IF NOT EXISTS room_people (
    user_sub TEXT PRIMARY KEY,
    author_id TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    account_name TEXT NOT NULL,
    is_guest INTEGER NOT NULL DEFAULT 0,
    last_seen_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS room_people_seen ON room_people(last_seen_at DESC)`,
  // A room creator's short list for quick invites when making a new room.
  `CREATE TABLE IF NOT EXISTS room_people_saved (
    owner_sub TEXT NOT NULL,
    person_sub TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, person_sub)
  )`,
  `CREATE INDEX IF NOT EXISTS room_people_saved_owner ON room_people_saved(owner_sub, created_at DESC)`,
  // A private nickname one viewer gives someone in their own people list. Guest
  // tags like #a1b2c3 are hard to remember, so this turns one into a name that
  // viewer recognises without changing the name anyone else sees.
  `CREATE TABLE IF NOT EXISTS room_people_labels (
    owner_sub TEXT NOT NULL,
    person_sub TEXT NOT NULL,
    label TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, person_sub)
  )`,
  // The current Buffy Code project per person. The browser still holds a copy,
  // but this is what survives a reload on another device, and it is the state
  // the sandbox and the next turn actually edit.
  `CREATE TABLE IF NOT EXISTS code_workspaces (
    owner_sub TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // The previous states of that project, so one bad turn can be undone. Only
  // the newest few are kept; this is undo, not an archive.
  `CREATE TABLE IF NOT EXISTS code_workspace_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS code_workspace_versions_owner ON code_workspace_versions(owner_sub, created_at DESC)`,
  // Rolled-up traffic. D1 bills rows *scanned*, so a dashboard query over the
  // raw site_visits table got slower and more expensive every day until it
  // exhausted the free daily row-read allowance. These four tables are written
  // once per visit instead, and their size depends on calendar days and people
  // — never on how much history sits behind them — so reading them costs the
  // same on day 400 as on day 1.
  `CREATE TABLE IF NOT EXISTS traffic_daily (
    day TEXT PRIMARY KEY,
    visitors INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS traffic_paths (
    day TEXT NOT NULL,
    path TEXT NOT NULL,
    visitors INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, path)
  )`,
  // One row per counted person per day: exact daily uniques, and the only
  // input the returning/retained counts need.
  `CREATE TABLE IF NOT EXISTS traffic_day_people (
    day TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    PRIMARY KEY (day, visitor_hash)
  )`,
  // The returning count asks "was this person here this week" per person, so it
  // looks people up by hash rather than by day.
  `CREATE INDEX IF NOT EXISTS traffic_day_people_visitor ON traffic_day_people(visitor_hash)`,
  // One row per counted person ever. All-time uniques are COUNT(*) here instead
  // of COUNT(DISTINCT) over every visit.
  `CREATE TABLE IF NOT EXISTS traffic_people (
    visitor_hash TEXT PRIMARY KEY,
    first_day TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS traffic_people_first_day ON traffic_people(first_day)`,
  // One-off migration markers, so a backfill runs once and not on every request.
  `CREATE TABLE IF NOT EXISTS traffic_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  // The proxy expires its own capability tokens by message_id prefix and age.
  // Without this index the DELETE scanned every build token — about 1.2k rows
  // read each time a preview was opened. age is in the index too, so the prune
  // is one range seek instead of a scan plus a filter.
  `CREATE INDEX IF NOT EXISTS build_embeds_message_age ON build_embeds(message_id, created_at)`,
  // How many people opened each game today. The traffic tables cannot answer
  // this: they drop the query string on purpose, and a game's handle lives
  // there. One row per (day, handle) is bounded by the catalogue and the day,
  // so the shelf's live counts cost the same on day 400 as on day 1.
  `CREATE TABLE IF NOT EXISTS game_plays (
    day TEXT NOT NULL,
    code TEXT NOT NULL,
    plays INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, code)
  )`,
  // A page built in Build, published by its author. The id is the public
  // address (`/p/<id>`), so it carries no owner, title or date.
  `CREATE TABLE IF NOT EXISTS published_pages (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    html TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS published_pages_owner ON published_pages(owner_sub, created_at DESC)`,

  // The daily leaderboard: one row per browser, keyed by a random device id.
  // A name and a streak are the only things stored, so no account is needed.
  // `day` and `done` are the last day played and how many dailies it finished
  // that day, which is what a run of days is counted from.
  `CREATE TABLE IF NOT EXISTS daily_players (
    device TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    day TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS daily_players_rank ON daily_players(streak DESC, done DESC, updated_at DESC)`,
  // Who played the most today, and the run of days behind each player. One row
  // per browser, keyed by the same random device id the daily board uses. The
  // count resets on a new day, so the table stays bounded by players, not time.
  `CREATE TABLE IF NOT EXISTS player_runs (
    device TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    day TEXT NOT NULL,
    plays INTEGER NOT NULL DEFAULT 0,
    seconds INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS player_runs_rank ON player_runs(day, plays DESC, streak DESC, updated_at DESC)`,
  // A new statement also moves `schema:<count>` on, so the guarded ALTER below
  // runs on a database that already has the table without the time column. This
  // index touches no new column: one on `seconds` would run before the ALTER
  // and fail the whole pass with "no such column".
  `CREATE INDEX IF NOT EXISTS player_runs_day ON player_runs(day)`,

]

let ready: Promise<void> | undefined

/**
 * Add a column to a table that may already exist. CREATE TABLE IF NOT EXISTS
 * cannot grow an old table, and D1 has no migration tool, so each new column
 * gets its own guarded ALTER. A duplicate-column error means the migration was
 * already applied and is safe to ignore.
 */
async function addAttachmentColumn(db: D1Database, table: 'message_attachments' | 'room_message_attachments') {
  try {
    await db.prepare(`ALTER TABLE ${table} ADD COLUMN r2_key TEXT`).run()
  } catch (error) {
    if (!/duplicate column|already exists/i.test(String(error))) throw error
  }
}

async function addPlayTimeColumn(db: D1Database) {
  try {
    await db.prepare(`ALTER TABLE player_runs ADD COLUMN seconds INTEGER NOT NULL DEFAULT 0`).run()
  } catch (error) {
    if (!/duplicate column|already exists/i.test(String(error))) throw error
  }
}

async function addRoomInviteNotificationColumns(db: D1Database) {
  let added = false
  for (const sql of [
    `ALTER TABLE room_access ADD COLUMN invited_at INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE room_access ADD COLUMN invited_by TEXT`,
    `ALTER TABLE room_access ADD COLUMN invite_seen INTEGER NOT NULL DEFAULT 0`,
  ]) {
    try {
      await db.prepare(sql).run()
      added = true
    } catch (error) {
      if (!/duplicate column|already exists/i.test(String(error))) throw error
    }
  }
  if (added) {
    // Old link-invite grants predate notifications. They are already open, so
    // do not replay every historical invite on the first request after deploy.
    await db.prepare(`UPDATE room_access SET invited_at = created_at WHERE invited_at = 0`).run()
    await db.prepare(`UPDATE room_access SET invite_seen = 1 WHERE invited = 1 AND invite_seen = 0`).run()
  }
}

async function addRoomActivityColumn(db: D1Database) {
  try {
    await db.prepare(`ALTER TABLE chat_rooms ADD COLUMN last_active_at INTEGER NOT NULL DEFAULT 0`).run()
  } catch (error) {
    if (!/duplicate column|already exists/i.test(String(error))) throw error
  }
  // The backfill for existing rooms lives in `once` below, so it runs once per
  // database instead of on every isolate start.
}

async function addTrafficConfirmedColumn(db: D1Database) {
  try {
    await db.prepare(`ALTER TABLE site_visits ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0`).run()
  } catch (error) {
    if (!/duplicate column|already exists/i.test(String(error))) throw error
    return
  }
  // Only rows that already had a second view are real visitors. Without this a
  // new column would read as zero lifetime traffic on an existing database.
  await db
    .prepare(
      `UPDATE site_visits SET confirmed = 1
        WHERE visitor_hash IN (
          SELECT visitor_hash FROM site_visits GROUP BY visitor_hash
           HAVING SUM(hits) > 1 OR COUNT(*) > 1
        )`,
    )
    .run()
}

async function addRoomInviteColumns(db: D1Database) {
  for (const sql of [
    `ALTER TABLE chat_rooms ADD COLUMN invite_token TEXT`,
    `ALTER TABLE room_access ADD COLUMN invited INTEGER NOT NULL DEFAULT 0`,
  ]) {
    try {
      await db.prepare(sql).run()
    } catch (error) {
      if (!/duplicate column|already exists/i.test(String(error))) throw error
    }
  }
}

/**
 * Run a data migration once per database, ever. `traffic_meta` is the marker
 * store the traffic rollups already use; the first request after deploy marks
 * the key, and every later cold start skips the statement entirely.
 */
async function once(db: D1Database, key: string, run: () => Promise<unknown>): Promise<void> {
  const done = await db.prepare(`SELECT value FROM traffic_meta WHERE key = ?`).bind(key).first()
  if (done) return
  await run()
  await db
    .prepare(`INSERT OR REPLACE INTO traffic_meta (key, value) VALUES (?, ?)`)
    .bind(key, String(Date.now()))
    .run()
}

export function ensureSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // Every statement in this pass is idempotent, but D1 bills a row write for a
    // CREATE ... IF NOT EXISTS that changes nothing, and a Pages isolate is born
    // on most requests: ~2.5k cold starts in twelve hours replayed the whole
    // schema for ~30k writes a day. The marker is keyed by SCHEMA's own SQL, so
    // changing a statement makes the pass run once more, and a database that has
    // never been built has no marker and gets everything.
    // Keyed by the content, not the count. Two sessions adding one statement
    // each kept the same length, so the second session's column was never
    // added: the marker said the pass had run. A hash of the SQL cannot be
    // taken by a different set of statements.
    let fingerprint = 2166136261
    for (const sql of SCHEMA) {
      for (let index = 0; index < sql.length; index += 1) {
        fingerprint ^= sql.charCodeAt(index)
        fingerprint = Math.imul(fingerprint, 16777619)
      }
    }
    const schemaKey = `schema:${SCHEMA.length}:${(fingerprint >>> 0).toString(36)}`
    const built = await db
      .prepare(`SELECT value FROM traffic_meta WHERE key = ?`)
      .bind(schemaKey)
      .first<{ value: string }>()
      .catch((error) => {
        // A database that has never been built has no marker table, and needs
        // the whole pass. Any other failure is a busy moment, and replaying
        // ~140 statements that are already applied is not a repair: it was
        // about 230 full passes a day of queries for nothing.
        if (/no such table|does not exist/i.test(String(error))) return null
        throw error
      })
    if (built) return
    await db.batch(SCHEMA.map((sql) => db.prepare(sql)))
    await addAttachmentColumn(db, 'message_attachments')
    await addAttachmentColumn(db, 'room_message_attachments')
    await addRoomInviteColumns(db)
    await addTrafficConfirmedColumn(db)
    await addRoomInviteNotificationColumns(db)
    await addRoomActivityColumn(db)
    await addPlayTimeColumn(db)
    await db.prepare(`CREATE INDEX IF NOT EXISTS player_runs_time ON player_runs(day, seconds DESC)`).run()
    await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS chat_rooms_invite_token ON chat_rooms(invite_token)`).run()
    // Preserve recent messages from the old single-room deployment, and give
    // rooms that predate last_active_at a full grace window. Both are no-ops
    // once applied, but a no-op UPDATE still costs a row write and an isolate
    // replays this pass on every cold start — 11.8k writes in two days for
    // rows that were already correct.
    await once(db, 'room_lobby', () => db.prepare(`UPDATE room_messages SET room = 'general' WHERE room = 'lobby'`).run())
    await once(db, 'room_activity_backfill', () =>
      db.prepare(`UPDATE chat_rooms SET last_active_at = ? WHERE last_active_at = 0`).bind(Date.now()).run(),
    )
    await db.prepare(`INSERT OR REPLACE INTO traffic_meta (key, value) VALUES (?, ?)`).bind(schemaKey, String(Date.now())).run()
  })().then(
    () => undefined,
    (error) => {
      ready = undefined
      throw error
    },
  )
  return ready
}

export const requireDb: MiddlewareHandler<AppContext> = async (c, next) => {
  const db = c.env.DB
  if (!db) {
    return c.json({ error: 'database_missing', message: 'No database is attached yet. Add D1 storage named DB and redeploy.' }, 503)
  }
  await ensureSchema(db)
  c.set('db', db)
  await next()
}

export const id = () => crypto.randomUUID()
export const now = () => Date.now()

type Row = Record<string, unknown>

export function mapConversation(r: Row): Conversation {
  return {
    id: r.id as string,
    title: r.title as string,
    model: r.model as string,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    projectId: typeof r.project_id === 'string' ? r.project_id : null,
    reaction: typeof r.reaction === 'string' && r.reaction ? r.reaction : null,
  }
}

export function mapProject(r: Row): Project {
  return {
    id: r.id as string,
    name: r.name as string,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    conversationCount: Number(r.conversation_count ?? 0),
  }
}

function parseSources(value: unknown): Source[] | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return undefined
    const sources = parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const { title, url, snippet, publishedAt } = item as { title?: unknown; url?: unknown; snippet?: unknown; publishedAt?: unknown }
      if (typeof title !== 'string' || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return []
      return [{
        title,
        url,
        ...(typeof snippet === 'string' ? { snippet } : {}),
        ...(typeof publishedAt === 'number' && Number.isFinite(publishedAt) ? { publishedAt } : {}),
      }]
    })
    return sources.length ? sources.slice(0, 8) : undefined
  } catch {
    return undefined
  }
}

function parseTeam(value: unknown): TeamInfo | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as {
      models?: unknown
      drafts?: unknown
      reviewed?: unknown
      drafters?: unknown
      referee?: unknown
      verifier?: unknown
      verified?: unknown
      repaired?: unknown
      confidence?: unknown
    }
    if (!Array.isArray(parsed.models)) return undefined
    const models = parsed.models
      .filter((model): model is string => typeof model === 'string' && Boolean(model.trim()))
      .map((model) => model.trim())
      .slice(0, 6)
    if (!models.length) return undefined
    const cleanLabel = (label: unknown) => (typeof label === 'string' && label.trim() ? label.trim().slice(0, 80) : undefined)
    const drafters = Array.isArray(parsed.drafters)
      ? parsed.drafters.filter((label): label is string => typeof label === 'string' && Boolean(label.trim())).map((label) => label.trim().slice(0, 80)).slice(0, 3)
      : []
    const referee = cleanLabel(parsed.referee)
    const verifier = cleanLabel(parsed.verifier)
    const confidence = parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low' ? parsed.confidence : 'low'
    const drafts = typeof parsed.drafts === 'number' && Number.isFinite(parsed.drafts) ? Math.min(4, Math.max(1, Math.floor(parsed.drafts))) : models.length
    return {
      models,
      drafts,
      reviewed: parsed.reviewed === true,
      confidence,
      ...(drafters.length ? { drafters } : {}),
      ...(referee ? { referee } : {}),
      ...(verifier ? { verifier } : {}),
      ...(parsed.verified === true ? { verified: true } : {}),
      ...(parsed.repaired === true ? { repaired: true } : {}),
    }
  } catch {
    return undefined
  }
}

function parseProof(value: unknown): ProofInfo | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as { info?: Record<string, unknown> }
    const info = parsed?.info
    if (!info || typeof info !== 'object') return undefined
    const status = info.status
    const kind = info.kind
    if (status !== 'checking' && status !== 'verified' && status !== 'warning' && status !== 'failed' && status !== 'unverified') return undefined
    if (kind !== 'code' && kind !== 'math' && kind !== 'research' && kind !== 'structured' && kind !== 'general') return undefined
    const checks: ProofCheck[] = Array.isArray(info.checks)
      ? info.checks.map((check) => {
          if (!check || typeof check !== 'object') return null
          const row = check as Record<string, unknown>
          if (typeof row.id !== 'string' || typeof row.label !== 'string') return null
          const state: ProofCheck['status'] | null =
            row.status === 'pass' || row.status === 'fail' || row.status === 'unknown' ? row.status : null
          if (!state) return null
          return {
            id: row.id.slice(0, 80),
            label: row.label.slice(0, 160),
            status: state,
            critical: row.critical === true,
            ...(typeof row.detail === 'string' && row.detail ? { detail: row.detail.slice(0, 300) } : {}),
          }
        }).filter((check): check is ProofCheck => check !== null).slice(0, 12)
      : []
    const models = Array.isArray(info.models)
      ? info.models.filter((model): model is string => typeof model === 'string' && Boolean(model.trim())).map((model) => model.trim().slice(0, 80)).slice(0, 6)
      : []
    const rawMutants = (info.mutants ?? null) as { total?: unknown; killed?: unknown } | null
    const mutants = rawMutants && typeof rawMutants.total === 'number' && typeof rawMutants.killed === 'number'
      ? { total: Math.max(0, Math.min(8, Math.floor(rawMutants.total))), killed: Math.max(0, Math.min(8, Math.floor(rawMutants.killed))) }
      : null
    const asOf = Number.isFinite(Number(info.asOf)) ? Number(info.asOf) : Date.now()
    // A tab that closed before the browser runner reported leaves the record
    // checking. It must visibly decay; it never becomes a pass.
    const stale = status === 'checking' && Date.now() - asOf > 15 * 60_000
    return {
      status: stale ? 'unverified' : status,
      kind,
      checks,
      attempts: Math.max(1, Math.min(4, Math.floor(Number(info.attempts) || 1))),
      candidates: Math.max(1, Math.min(4, Math.floor(Number(info.candidates) || 1))),
      mutants,
      models,
      asOf,
      ...(stale
        ? { reason: 'the code check did not finish' }
        : typeof info.reason === 'string' && info.reason
          ? { reason: info.reason.slice(0, 160) }
          : {}),
    }
  } catch {
    return undefined
  }
}

function parseResearch(value: unknown): ResearchInfo | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as { info?: Record<string, unknown> }
    const info = parsed?.info
    if (!info || typeof info !== 'object') return undefined
    const status = info.status
    if (status !== 'checking' && status !== 'verified' && status !== 'warning' && status !== 'failed' && status !== 'unverified') return undefined
    const question = typeof info.question === 'string' ? info.question.trim().slice(0, 2_000) : ''
    if (!question) return undefined
    const queries = Array.isArray(info.queries)
      ? info.queries.filter((query): query is string => typeof query === 'string' && Boolean(query.trim())).map((query) => query.trim().slice(0, 160)).slice(0, 6)
      : []
    const sourceOrder = Array.isArray(info.sourceOrder)
      ? info.sourceOrder.filter((url): url is string => typeof url === 'string' && /^https?:\/\//i.test(url)).slice(0, 8)
      : []
    const claims: ResearchClaim[] = Array.isArray(info.claims)
      ? info.claims.flatMap((claim) => {
          if (!claim || typeof claim !== 'object') return []
          const row = claim as Record<string, unknown>
          if (typeof row.id !== 'string' || typeof row.text !== 'string') return []
          const claimStatus: ResearchClaim['status'] | null =
            row.status === 'supported' || row.status === 'single-source' || row.status === 'unsupported' ? row.status : null
          if (!claimStatus) return []
          const sourceUrls = Array.isArray(row.sourceUrls)
            ? row.sourceUrls.filter((url): url is string => typeof url === 'string' && /^https?:\/\//i.test(url)).slice(0, 5)
            : []
          return [{ id: row.id.slice(0, 40), text: row.text.trim().slice(0, 500), sourceUrls, status: claimStatus }]
        }).slice(0, 8)
      : []
    const counts = info.counts && typeof info.counts === 'object' ? (info.counts as Record<string, unknown>) : {}
    const models = Array.isArray(info.models)
      ? info.models.filter((model): model is string => typeof model === 'string' && Boolean(model.trim())).map((model) => model.trim().slice(0, 80)).slice(0, 4)
      : []
    const asOf = Number.isFinite(Number(info.asOf)) ? Number(info.asOf) : Date.now()
    return {
      status,
      question,
      queries,
      sourceOrder,
      claims,
      counts: {
        sources: Math.max(0, Math.min(12, Math.floor(Number(counts.sources) || sourceOrder.length))),
        supported: claims.filter((claim) => claim.status === 'supported').length,
        singleSource: claims.filter((claim) => claim.status === 'single-source').length,
        unsupported: claims.filter((claim) => claim.status === 'unsupported').length,
        conflicts: Math.max(0, Math.min(12, Math.floor(Number(counts.conflicts) || 0))),
      },
      models,
      asOf,
      ...(typeof info.reason === 'string' && info.reason ? { reason: info.reason.slice(0, 200) } : {}),
    }
  } catch {
    return undefined
  }
}

export function parseAnalysis(value: unknown): AnalysisInfo | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as { info?: Record<string, unknown> }
    const info = parsed?.info
    if (!info || typeof info !== 'object') return undefined
    const status = info.status
    if (status !== 'checking' && status !== 'verified' && status !== 'warning' && status !== 'failed' && status !== 'unverified') return undefined
    const question = typeof info.question === 'string' ? info.question.trim().slice(0, 2_000) : ''
    const datasetId = typeof info.datasetId === 'string' ? info.datasetId.slice(0, 80) : ''
    const fileName = typeof info.fileName === 'string' ? info.fileName.trim().slice(0, 180) : ''
    const code = typeof info.code === 'string' ? info.code.slice(0, 8_000) : ''
    if (!question || !datasetId || !fileName || !code.trim()) return undefined
    const columns = Array.isArray(info.columns)
      ? info.columns.filter((column): column is string => typeof column === 'string' && Boolean(column.trim())).map((column) => column.trim().slice(0, 120)).slice(0, 60)
      : []
    const models = Array.isArray(info.models)
      ? info.models.filter((model): model is string => typeof model === 'string' && Boolean(model.trim())).map((model) => model.trim().slice(0, 80)).slice(0, 4)
      : []
    const stdout = typeof info.stdout === 'string' ? info.stdout.slice(0, 12_000) : undefined
    const chart = typeof info.chart === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(info.chart) && info.chart.length <= 200_000 ? info.chart : undefined
    const error = typeof info.error === 'string' && info.error ? info.error.slice(0, 500) : undefined
    const asOf = Number.isFinite(Number(info.asOf)) ? Number(info.asOf) : Date.now()
    // A closed tab leaves the run checking. It must decay rather than ever
    // looking like a successful execution.
    const stale = status === 'checking' && Date.now() - asOf > 10 * 60_000
    return {
      status: stale ? 'unverified' : status,
      question,
      datasetId,
      fileName,
      code,
      ...(stdout ? { stdout } : {}),
      ...(chart ? { chart } : {}),
      ...(error ? { error } : {}),
      rows: Math.max(0, Math.min(100_000_000, Math.floor(Number(info.rows) || 0))),
      columns,
      models,
      asOf,
      ...(stale
        ? { reason: 'the Python run did not finish' }
        : typeof info.reason === 'string' && info.reason
          ? { reason: info.reason.slice(0, 200) }
          : {}),
    }
  } catch {
    return undefined
  }
}

export function parseCanvas(value: unknown): CanvasInfo | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as { info?: Record<string, unknown> }
    const info = parsed?.info
    if (!info || typeof info !== 'object') return undefined
    if (info.status !== 'ready' && info.status !== 'warning') return undefined
    if (info.kind !== 'flashcards' && info.kind !== 'quiz') return undefined
    const title = typeof info.title === 'string' ? info.title.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    if (!title) return undefined
    const cards = Array.isArray(info.cards)
      ? info.cards.flatMap((card) => {
          if (!card || typeof card !== 'object') return []
          const row = card as Record<string, unknown>
          const front = typeof row.front === 'string' ? row.front.trim().slice(0, 240) : ''
          const back = typeof row.back === 'string' ? row.back.trim().slice(0, 500) : ''
          return front && back ? [{ front, back }] : []
        }).slice(0, 24)
      : []
    const questions = Array.isArray(info.questions)
      ? info.questions.flatMap((question) => {
          if (!question || typeof question !== 'object') return []
          const row = question as Record<string, unknown>
          const text = typeof row.question === 'string' ? row.question.trim().slice(0, 400) : ''
          const choices = Array.isArray(row.choices)
            ? row.choices.filter((choice): choice is string => typeof choice === 'string' && Boolean(choice.trim())).map((choice) => choice.trim().slice(0, 200)).slice(0, 4)
            : []
          const answer = Number(row.answer)
          if (!text || choices.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= choices.length) return []
          const explanation = typeof row.explanation === 'string' ? row.explanation.trim().slice(0, 400) : ''
          return [{ question: text, choices, answer, ...(explanation ? { explanation } : {}) }]
        }).slice(0, 10)
      : []
    if (info.kind === 'flashcards' ? !cards.length : !questions.length) return undefined
    const models = Array.isArray(info.models)
      ? info.models.filter((model): model is string => typeof model === 'string' && Boolean(model.trim())).map((model) => model.trim().slice(0, 80)).slice(0, 4)
      : []
    const verification = (() => {
      const raw = info.verification
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
      const value = raw as Record<string, unknown>
      if (value.status !== 'verified' && value.status !== 'warning') return undefined
      const checks = (Array.isArray(value.checks) ? value.checks : [])
        .flatMap((item) => {
          if (!item || typeof item !== 'object') return []
          const row = item as Record<string, unknown>
          if (typeof row.id !== 'string' || typeof row.label !== 'string') return []
          if (row.status !== 'pass' && row.status !== 'warn' && row.status !== 'fail') return []
          return [{
            id: row.id.slice(0, 80),
            label: row.label.slice(0, 160),
            status: row.status,
            ...(typeof row.detail === 'string' && row.detail ? { detail: row.detail.slice(0, 300) } : {}),
          }]
        })
        .slice(0, 24)
      if (!checks.length) return undefined
      return {
        status: value.status,
        checks,
        ...(typeof value.reviewer === 'string' && value.reviewer.trim() ? { reviewer: value.reviewer.trim().slice(0, 80) } : {}),
        repaired: value.repaired === true,
        spec: value.spec === true,
        score: Number.isFinite(Number(value.score)) ? Math.max(0, Math.min(100, Number(value.score))) : 0,
        asOf: Number.isFinite(Number(value.asOf)) ? Number(value.asOf) : Date.now(),
      }
    })()
    return {
      status: info.status,
      kind: info.kind,
      title,
      ...(cards.length ? { cards } : {}),
      ...(questions.length ? { questions } : {}),
      models,
      asOf: Number.isFinite(Number(info.asOf)) ? Number(info.asOf) : Date.now(),
      ...(typeof info.reason === 'string' && info.reason ? { reason: info.reason.slice(0, 200) } : {}),
      ...(verification ? { verification } : {}),
    }
  } catch {
    return undefined
  }
}

export function parseBuild(value: unknown): BuildInfo | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as { info?: Record<string, unknown> }
    const info = parsed?.info
    if (!info || typeof info !== 'object') return undefined
    if (info.status !== 'ready' && info.status !== 'warning') return undefined
    const html = typeof info.html === 'string' ? info.html.slice(0, 80_000) : ''
    const title = typeof info.title === 'string' && info.title.trim() ? info.title.trim().slice(0, 120) : 'Built page'
    if (!html.trim()) return undefined
    const kind = info.kind === 'embed' ? 'embed' : 'page'
    let sourceUrl: string | undefined
    if (typeof info.sourceUrl === 'string') {
      try {
        const url = new URL(info.sourceUrl)
        if (url.protocol === 'http:' || url.protocol === 'https:') sourceUrl = url.href
      } catch {
        /* not a usable source URL */
      }
    }
    const proxyUrl =
      typeof info.proxyUrl === 'string' && /^\/api\/web-proxy\/[a-f0-9]{48}$/.test(info.proxyUrl)
        ? info.proxyUrl
        : undefined
    if (kind === 'embed' && (!sourceUrl || !proxyUrl)) return undefined
    const pages = (kind === 'page' && Array.isArray(info.pages) ? info.pages : [])
      .flatMap((item) => {
        if (!item || typeof item !== 'object') return []
        const entry = item as { name?: unknown; html?: unknown }
        if (typeof entry.html !== 'string' || !entry.html.trim()) return []
        const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 60) : 'page.html'
        return [{ name, html: entry.html.slice(0, 60_000) }]
      })
      .slice(0, 4)
    const models = Array.isArray(info.models)
      ? info.models.filter((model): model is string => typeof model === 'string' && Boolean(model.trim())).map((model) => model.trim().slice(0, 80)).slice(0, 4)
      : []
    // The workspace is what makes the next Build turn edit files instead of
    // reprinting them. normalizeWorkspace already enforces the size budget.
    const files = kind === 'page' ? normalizeWorkspace(info.files) : []
    return {
      status: info.status,
      kind,
      title,
      html,
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(proxyUrl ? { proxyUrl } : {}),
      ...(pages.length > 1 ? { pages } : {}),
      ...(files.length ? { files } : {}),
      ...(info.interactive === true ? { interactive: true } : {}),
      models,
      asOf: Number.isFinite(Number(info.asOf)) ? Number(info.asOf) : Date.now(),
      ...(typeof info.reason === 'string' && info.reason ? { reason: info.reason.slice(0, 200) } : {}),
    }
  } catch {
    return undefined
  }
}

export function parseAgent(value: unknown): AgentInfo | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value) as { info?: Record<string, unknown> }
    const info = parsed?.info
    if (!info || typeof info !== 'object') return undefined
    const goal = typeof info.goal === 'string' ? info.goal.replace(/\s+/g, ' ').trim().slice(0, 2_000) : ''
    if (!goal) return undefined
    const status =
      info.status === 'planning' || info.status === 'running' || info.status === 'done' || info.status === 'partial' || info.status === 'failed'
        ? info.status
        : 'done'
    const steps: AgentStep[] = Array.isArray(info.steps)
      ? info.steps
          .flatMap((step, index) => {
            if (!step || typeof step !== 'object') return []
            const row = step as Record<string, unknown>
            const tool: AgentTool | null =
              row.tool === 'research' || row.tool === 'build' || row.tool === 'canvas' || row.tool === 'proof' || row.tool === 'answer' ? row.tool : null
            if (!tool) return []
            const state: AgentStep['status'] | null =
              row.status === 'pending' || row.status === 'running' || row.status === 'done' || row.status === 'skipped' || row.status === 'failed'
                ? row.status
                : null
            if (!state) return []
            const title = typeof row.title === 'string' ? row.title.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
            if (!title) return []
            const instruction = typeof row.instruction === 'string' ? row.instruction.replace(/\s+/g, ' ').trim().slice(0, 700) : ''
            const id = typeof row.id === 'string' && row.id.trim() ? row.id.trim().slice(0, 40) : `step-${index + 1}`
            const model = typeof row.model === 'string' && row.model.trim() ? row.model.trim().slice(0, 80) : undefined
            const detail = typeof row.detail === 'string' && row.detail.trim() ? row.detail.trim().slice(0, 200) : undefined
            const artifactMessageId = typeof row.artifactMessageId === 'string' ? row.artifactMessageId.slice(0, 80) : undefined
            const startedAt = Number(row.startedAt)
            const finishedAt = Number(row.finishedAt)
            return [{
              id,
              tool,
              title,
              instruction,
              status: state,
              ...(Number.isFinite(startedAt) ? { startedAt } : {}),
              ...(Number.isFinite(finishedAt) ? { finishedAt } : {}),
              ...(model ? { model } : {}),
              ...(detail ? { detail } : {}),
              ...(artifactMessageId ? { artifactMessageId } : {}),
            }]
          })
          .slice(0, 7)
      : []
    if (!steps.length) return undefined
    const models = Array.isArray(info.models)
      ? info.models
          .filter((model): model is string => typeof model === 'string' && Boolean(model.trim()))
          .map((model) => model.trim().slice(0, 80))
          .slice(0, 8)
      : []
    const receipt = typeof info.receipt === 'string' ? info.receipt.replace(/\s+/g, ' ').trim().slice(0, 400) : ''
    const asOf = Number.isFinite(Number(info.asOf)) ? Number(info.asOf) : Date.now()
    const stale = (status === 'planning' || status === 'running') && Date.now() - asOf > 15 * 60_000
    return {
      goal,
      status: stale ? 'partial' : status,
      steps,
      receipt: stale ? 'Run stopped before it finished.' : receipt,
      models,
      asOf,
      ...(stale
        ? { reason: 'the run stopped before it finished' }
        : typeof info.reason === 'string' && info.reason
          ? { reason: info.reason.slice(0, 200) }
          : {}),
    }
  } catch {
    return undefined
  }
}

export function mapMessage(r: Row): Message {
  return {
    id: r.id as string,
    conversationId: r.conversation_id as string,
    role: r.role as Message['role'],
    content: r.content as string,
    model: (r.model as string | null) ?? null,
    interrupted: Boolean(r.interrupted),
    createdAt: Number(r.created_at),
    reasoning: typeof r.reasoning === 'string' && r.reasoning ? r.reasoning : undefined,
    reasoningMs: typeof r.reasoning_ms === 'number' ? r.reasoning_ms : undefined,
    sources: parseSources(r.sources),
    team: parseTeam(r.team),
    proof: parseProof(r.proof),
    research: parseResearch(r.research),
    analysis: parseAnalysis(r.analysis),
    build: parseBuild(r.build),
    canvas: parseCanvas(r.canvas),
    agent: parseAgent(r.agent),
    feedback: r.feedback === 'up' ? 'up' : r.feedback === 'down' ? 'down' : undefined,
  }
}

/** Midnight UTC that started the current day, and the next one. */
export function utcDay(at = now()): { start: number; end: number } {
  const start = new Date(at)
  start.setUTCHours(0, 0, 0, 0)
  return { start: start.getTime(), end: start.getTime() + 86_400_000 }
}

/**
 * Replies generated today, including ones still streaming and ones the user
 * stopped: each one spent API credits. Regenerating counts; a request the API
 * refused does not.
 */
export async function repliesToday(db: D1Database, owner: string): Promise<number> {
  const { start } = utcDay()
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM messages WHERE owner_sub = ? AND role = 'assistant' AND created_at >= ?`)
    .bind(owner, start)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

/** Completed research reports today, used for the separate 3/day cap. */
export async function researchToday(db: D1Database, owner: string): Promise<number> {
  const { start } = utcDay()
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM message_research WHERE owner_sub = ? AND created_at >= ?`)
    .bind(owner, start)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

/** Analyses today, used for the separate small cap. */
export async function analysisToday(db: D1Database, owner: string): Promise<number> {
  const { start } = utcDay()
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM message_analysis WHERE owner_sub = ? AND created_at >= ?`)
    .bind(owner, start)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

/** Built pages today, used for the separate small cap. */
export async function buildToday(db: D1Database, owner: string): Promise<number> {
  const { start } = utcDay()
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM message_build WHERE owner_sub = ? AND created_at >= ?`)
    .bind(owner, start)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

/**
 * Every free-mode counter for today in one statement. The D1 session used by
 * workerd rejects several statements in a request, so this is deliberately a
 * single query with sub-selects rather than four round trips.
 */
export async function usageToday(
  db: D1Database,
  owner: string,
): Promise<{ replies: number; research: number; analyze: number; build: number }> {
  const { start } = utcDay()
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM messages WHERE owner_sub = ? AND role = 'assistant' AND created_at >= ?) AS replies,
         (SELECT COUNT(*) FROM message_research WHERE owner_sub = ? AND created_at >= ?) AS research,
         (SELECT COUNT(*) FROM message_analysis WHERE owner_sub = ? AND created_at >= ?) AS analyze,
         (SELECT COUNT(*) FROM message_build WHERE owner_sub = ? AND created_at >= ?) AS build`,
    )
    .bind(owner, start, owner, start, owner, start, owner, start)
    .first<{ replies: number; research: number; analyze: number; build: number }>()
  return {
    replies: Number(row?.replies ?? 0),
    research: Number(row?.research ?? 0),
    analyze: Number(row?.analyze ?? 0),
    build: Number(row?.build ?? 0),
  }
}

export type GuestUsage = { replies: number; research: number; analyze: number; build: number }
export type GuestUsageKind = keyof GuestUsage
export type GuestUsageLimits = GuestUsage

/**
 * The cookie-independent guest allowance for today. `key` is a hashed client
 * address, never a raw address. A guest who clears their cookie gets a new
 * conversation identity but the same ledger row and the same remaining quota.
 */
export async function guestUsageToday(db: D1Database, key: string): Promise<GuestUsage> {
  const { start } = utcDay()
  const row = await db
    .prepare(`SELECT replies, research, analyze, build FROM guest_daily_usage WHERE ip_hash = ? AND day_start = ?`)
    .bind(key, start)
    .first<GuestUsage>()
  return {
    replies: Number(row?.replies ?? 0),
    research: Number(row?.research ?? 0),
    analyze: Number(row?.analyze ?? 0),
    build: Number(row?.build ?? 0),
  }
}

/**
 * Claim one guest turn atomically. The reply counter is always claimed; a
 * research, analyze or build counter is claimed only when that mode will run.
 * Returning null means one of those allowances was already full, and no
 * counter was changed.
 */
export async function claimGuestTurn(
  db: D1Database,
  key: string,
  needs: { research?: boolean; analyze?: boolean; build?: boolean },
  limits: GuestUsageLimits,
): Promise<GuestUsage | null> {
  const { start } = utcDay()
  const research = needs.research ? 1 : 0
  const analyze = needs.analyze ? 1 : 0
  const build = needs.build ? 1 : 0
  const row = await db
    .prepare(
      `INSERT INTO guest_daily_usage (ip_hash, day_start, replies, research, analyze, build, updated_at)
       VALUES (?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(ip_hash, day_start) DO UPDATE SET
         replies = guest_daily_usage.replies + 1,
         research = guest_daily_usage.research + excluded.research,
         analyze = guest_daily_usage.analyze + excluded.analyze,
         build = guest_daily_usage.build + excluded.build,
         updated_at = excluded.updated_at
       WHERE guest_daily_usage.replies < ?
         AND (? = 0 OR guest_daily_usage.research < ?)
         AND (? = 0 OR guest_daily_usage.analyze < ?)
         AND (? = 0 OR guest_daily_usage.build < ?)
       RETURNING replies, research, analyze, build`,
    )
    .bind(key, start, research, analyze, build, now(), limits.replies, research, limits.research, analyze, limits.analyze, build, limits.build)
    .first<GuestUsage>()
  await pruneGuestUsage(db, start)
  return row
    ? { replies: Number(row.replies), research: Number(row.research), analyze: Number(row.analyze), build: Number(row.build) }
    : null
}

/** Claim one extra guest tool use, used by Agent right before it runs a tool. */
export async function claimGuestUsage(db: D1Database, key: string, kind: GuestUsageKind, limit: number): Promise<boolean> {
  const { start } = utcDay()
  const row = await db
    .prepare(
      `INSERT INTO guest_daily_usage (ip_hash, day_start, ${kind}, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(ip_hash, day_start) DO UPDATE SET
         ${kind} = guest_daily_usage.${kind} + 1,
         updated_at = excluded.updated_at
       WHERE guest_daily_usage.${kind} < ?
       RETURNING ${kind} AS used`,
    )
    .bind(key, start, now(), limit)
    .first<{ used: number }>()
  await pruneGuestUsage(db, start)
  return Boolean(row)
}

/** Keep the ledger bounded without adding housekeeping to every request. */
async function pruneGuestUsage(db: D1Database, todayStart: number): Promise<void> {
  if (Math.random() >= 0.02) return
  await db
    .prepare('DELETE FROM guest_daily_usage WHERE day_start < ?')
    .bind(todayStart - 3 * 86_400_000)
    .run()
    .catch(() => undefined)
}

/** A conversation title from its first message: the first line, cut at a word. */
export function titleFrom(content: string): string {
  const line = content.trim().split(/\r?\n/)[0]?.replace(/\s+/g, ' ').trim() ?? ''
  if (line.length <= 48) return line || 'New chat'
  const cut = line.slice(0, 48)
  const space = cut.lastIndexOf(' ')
  return `${(space > 24 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, '')}…`
}

export type StoredCodeWorkspace = {
  title: string
  files: WorkspaceFile[]
  plan: PlanItem[]
  updatedAt: number
}

/**
 * The current Buffy Code project. One row per person: the browser keeps a copy,
 * but this is what survives a reload elsewhere, and it is the workspace the
 * next turn and the sandbox actually edit.
 */
export const CODE_WORKSPACE_VERSIONS = 5

export async function saveCodeWorkspace(
  db: D1Database,
  owner: string,
  value: { title: string; files: WorkspaceFile[]; plan?: PlanItem[] | null },
  at = Date.now(),
): Promise<void> {
  const files = normalizeWorkspace(value.files)
  if (!files.length) return
  const title = value.title.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Buffy project'
  const plan = (value.plan ?? [])
    .flatMap((item) =>
      item && typeof item.text === 'string' && item.text.trim()
        ? [{ text: item.text.trim().slice(0, 120), done: item.done === true }]
        : [],
    )
    .slice(0, PLAN_LIMIT)
  const content = JSON.stringify({ files, plan })
  // Keep the state this save replaces, so the turn can be undone.
  const existing = await db
    .prepare(`SELECT title, content, updated_at FROM code_workspaces WHERE owner_sub = ?`)
    .bind(owner)
    .first<{ title: string; content: string; updated_at: number }>()
  if (existing && existing.content !== content) {
    await db
      .prepare(
        `INSERT INTO code_workspace_versions (owner_sub, title, content, created_at) VALUES (?, ?, ?, ?)`,
      )
      .bind(owner, existing.title, existing.content, existing.updated_at || at)
      .run()
  }
  await db
    .prepare(
      `INSERT INTO code_workspaces (owner_sub, title, content, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET title = excluded.title, content = excluded.content, updated_at = excluded.updated_at`,
    )
    .bind(owner, title, content, at)
    .run()
  if (existing) {
    await db
      .prepare(
        `DELETE FROM code_workspace_versions
         WHERE owner_sub = ?
           AND id NOT IN (SELECT id FROM code_workspace_versions WHERE owner_sub = ? ORDER BY created_at DESC, id DESC LIMIT ${CODE_WORKSPACE_VERSIONS})`,
      )
      .bind(owner, owner)
      .run()
  }
}

/** How many undo steps this project has. */
export async function countCodeWorkspaceVersions(db: D1Database, owner: string): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM code_workspace_versions WHERE owner_sub = ?`)
    .bind(owner)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

/** Puts the newest saved state back as the current one, and drops that step. */
export async function revertCodeWorkspace(db: D1Database, owner: string): Promise<StoredCodeWorkspace | undefined> {
  const version = await db
    .prepare(
      `SELECT id, title, content, created_at FROM code_workspace_versions WHERE owner_sub = ? ORDER BY created_at DESC, id DESC LIMIT 1`,
    )
    .bind(owner)
    .first<{ id: number; title: string; content: string; created_at: number }>()
  if (!version) return undefined
  await db
    .prepare(
      `INSERT INTO code_workspaces (owner_sub, title, content, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET title = excluded.title, content = excluded.content, updated_at = excluded.updated_at`,
    )
    .bind(owner, version.title, version.content, Date.now())
    .run()
  await db
    .prepare(`DELETE FROM code_workspace_versions WHERE owner_sub = ? AND id = ?`)
    .bind(owner, version.id)
    .run()
  return loadCodeWorkspace(db, owner)
}

/**
 * Forgets the saved project and its undo history. "New" has to clear this too:
 * the browser dropping its copy only makes the restore read the server's copy,
 * and the next turn would edit the project the person just left.
 */
export async function clearCodeWorkspace(db: D1Database, owner: string): Promise<void> {
  await db.prepare(`DELETE FROM code_workspace_versions WHERE owner_sub = ?`).bind(owner).run()
  await db.prepare(`DELETE FROM code_workspaces WHERE owner_sub = ?`).bind(owner).run()
}

/** Reads that project back, or undefined when there is none worth restoring. */
export async function loadCodeWorkspace(db: D1Database, owner: string): Promise<StoredCodeWorkspace | undefined> {
  const row = await db
    .prepare(`SELECT title, content, updated_at FROM code_workspaces WHERE owner_sub = ?`)
    .bind(owner)
    .first<{ title: string; content: string; updated_at: number }>()
  if (!row) return undefined
  try {
    const parsed = JSON.parse(row.content) as { files?: unknown; plan?: unknown }
    const files = normalizeWorkspace(parsed.files)
    if (!files.length) return undefined
    const plan: PlanItem[] = Array.isArray(parsed.plan)
      ? parsed.plan
          .flatMap((item) => {
            if (!item || typeof item !== 'object') return []
            const raw = item as { text?: unknown; done?: unknown }
            if (typeof raw.text !== 'string' || !raw.text.trim()) return []
            return [{ text: raw.text.trim().slice(0, 120), done: raw.done === true }]
          })
          .slice(0, PLAN_LIMIT)
      : []
    return {
      title: row.title.trim().slice(0, 120) || 'Buffy project',
      files,
      plan,
      updatedAt: Number(row.updated_at) || Date.now(),
    }
  } catch {
    return undefined
  }
}
