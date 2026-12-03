import path from "node:path";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Local development: PGlite (real Postgres compiled to WASM) running in memory, saved to
// .data/presence-db.tar.gz. On-disk PGlite gets corrupted when the dev server is killed on
// Windows, so the whole database is snapshotted a few seconds after each change: written to a
// temp file and renamed into place (a crash loses at most a few seconds, never the file).
// Production (DATABASE_URL set, e.g. Neon): a real Postgres server through postgres-js; same schema.
// On Vercel without DATABASE_URL the database lives in /tmp and resets: the app says so on every page.
// PRESENCE_DATA_DIR: a different folder for tests or a second server (never share one between two servers)
export const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
/** True when data can vanish: hosted without a real database. */
export const ephemeralDb = !DATABASE_URL && !!process.env.VERCEL;
const DATA_DIR = process.env.PRESENCE_DATA_DIR ? path.resolve(process.env.PRESENCE_DATA_DIR)
  : process.env.VERCEL ? "/tmp/presence-data" : path.join(process.cwd(), ".data");
const SNAPSHOT = path.join(DATA_DIR, "presence-db.tar.gz");
const SAVE_EVERY_MS = 3000;

const SCHEMA_SQL = `
create table if not exists "user" (
  id text primary key, name text not null, email text not null unique,
  email_verified boolean not null default false, image text,
  created_at timestamp not null default now(), updated_at timestamp not null default now());
create table if not exists session (
  id text primary key, expires_at timestamp not null, token text not null unique,
  created_at timestamp not null default now(), updated_at timestamp not null default now(),
  ip_address text, user_agent text, user_id text not null references "user"(id) on delete cascade);
create table if not exists account (
  id text primary key, account_id text not null, provider_id text not null,
  user_id text not null references "user"(id) on delete cascade,
  access_token text, refresh_token text, id_token text,
  access_token_expires_at timestamp, refresh_token_expires_at timestamp, scope text, password text,
  created_at timestamp not null default now(), updated_at timestamp not null default now());
create table if not exists verification (
  id text primary key, identifier text not null, value text not null, expires_at timestamp not null,
  created_at timestamp not null default now(), updated_at timestamp not null default now());
create table if not exists brain (
  user_id text primary key references "user"(id) on delete cascade, data jsonb not null,
  plan text not null default 'free', updated_at timestamp not null default now());
create table if not exists idea (
  id text primary key, user_id text not null references "user"(id) on delete cascade,
  title text not null, hook text not null default '', angle text not null default '', pillar text not null default '',
  type text not null default 'lesson', format text not null default 'linkedin', source text not null default 'brain',
  status text not null default 'new', week text not null, created_at timestamp not null default now());
create table if not exists draft (
  id text primary key, user_id text not null references "user"(id) on delete cascade, idea_id text,
  kind text not null, title text not null default '', body text not null default '', original text not null default '',
  data jsonb not null default '{}'::jsonb, pillar text not null default '', idea_type text not null default '',
  status text not null default 'draft', scheduled_at timestamp, posted_at timestamp,
  created_at timestamp not null default now(), updated_at timestamp not null default now());
create table if not exists project (
  id text primary key, user_id text not null references "user"(id) on delete cascade,
  name text not null, status text not null default 'waiting_upload', stage text, error text,
  caption_style text not null default 'karaoke', language text not null default 'auto',
  brief text not null default '', edit_type text not null default 'talking_pro',
  source_files jsonb not null default '[]'::jsonb, aspect text not null default '4:5',
  formats jsonb not null default '{}'::jsonb, music_mood text not null default 'chill',
  brand jsonb not null default '{}'::jsonb, draft_id text, duration_sec real, keep boolean not null default false,
  created_at timestamp not null default now(), updated_at timestamp not null default now());
create table if not exists clip (
  id text primary key, project_id text not null references project(id) on delete cascade,
  idx integer not null, file text not null, hook text, title text, why text, seconds real, meta jsonb,
  created_at timestamp not null default now());
create table if not exists usage (
  id text primary key, user_id text not null references "user"(id) on delete cascade,
  month text not null, kind text not null, detail text not null default '', model text,
  tokens_in integer not null default 0, tokens_out integer not null default 0, cost_usd real not null default 0,
  created_at timestamp not null default now());
alter table brain add column if not exists publisher_profile_id text;
alter table brain add column if not exists bonus_credits integer not null default 0;
alter table usage add column if not exists credits integer not null default 0;
alter table usage add column if not exists from_bonus integer not null default 0;
alter table project add column if not exists plan jsonb;
alter table project add column if not exists template text;
alter table project add column if not exists details jsonb not null default '{}'::jsonb;
alter table project add column if not exists reference_file text;
create table if not exists social_account (
  id text primary key, user_id text not null references "user"(id) on delete cascade,
  platform text not null, username text not null default '', active boolean not null default true,
  connected_at timestamp not null default now());
create table if not exists webhook_event (id text primary key, received_at timestamp not null default now());
create table if not exists chat (
  id text primary key, user_id text not null references "user"(id) on delete cascade, title text not null default 'New chat',
  messages jsonb not null default '[]'::jsonb, created_at timestamp not null default now(), updated_at timestamp not null default now());
create index if not exists chat_user on chat(user_id, updated_at);
create index if not exists draft_user on draft(user_id);
create index if not exists draft_due on draft(status, scheduled_at);
create index if not exists idea_user on idea(user_id, week);
create index if not exists usage_user on usage(user_id, month);
create table if not exists stored_file (
  key text primary key, user_id text not null references "user"(id) on delete cascade,
  mime text not null default 'application/octet-stream', size integer not null default 0, data bytea not null,
  created_at timestamp not null default now());
create index if not exists stored_file_user on stored_file(user_id);
alter table project add column if not exists review_token text;
create unique index if not exists project_review_token on project(review_token);
create table if not exists review_comment (
  id text primary key, project_id text not null references project(id) on delete cascade,
  clip_idx integer not null default 0, at_sec real not null default 0, name text not null default '', body text not null,
  done boolean not null default false, created_at timestamp not null default now());
create index if not exists review_comment_project on review_comment(project_id, created_at);
`;

type DB = ReturnType<typeof drizzle<typeof schema>>;
const g = globalThis as unknown as { __presenceDb?: { db: DB; ready: Promise<void>; client: PGlite }; __presencePg?: { db: DB; ready: Promise<void> } };

function createPg() {
  // small pool per server instance; prepare:false keeps it working behind poolers (Neon, PgBouncer).
  // Neon's free plan sleeps when idle and takes a few seconds to wake: allow for it.
  const client = postgres(DATABASE_URL, { max: 5, prepare: false, idle_timeout: 20, connect_timeout: 15, onnotice: () => {} });
  const db = drizzlePg(client, { schema }) as unknown as DB;
  // set up the tables once per instance; a failure is never cached, so the next request tries again
  let setup: Promise<void> | null = null;
  const attempt = async () => {
    for (let i = 0; ; i++) {
      try { await client.unsafe(SCHEMA_SQL); return; }
      catch (e) {
        if (i >= 2) throw e;
        console.error(`database not reachable yet (try ${i + 1}):`, e instanceof Error ? e.message : e);
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    }
  };
  const ensure = () => (setup ??= attempt().catch((e) => { setup = null; console.error("database setup failed:", e); throw e; }));
  // a thenable, so `await dbReady` re-runs the setup after a failure instead of failing forever
  const ready = { then: (ok?: (v: void) => unknown, bad?: (e: unknown) => unknown) => ensure().then(ok, bad) } as unknown as Promise<void>;
  return { db, ready };
}

function create() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const saved = fs.existsSync(SNAPSHOT) ? new Blob([fs.readFileSync(SNAPSHOT)]) : undefined;
  const client = new PGlite(saved ? { loadDataDir: saved } : {});
  const db = drizzle({ client, schema });
  const ready = client.exec(SCHEMA_SQL).then(() => {
    startSnapshots(client);
  });
  return { db, ready, client };
}

function startSnapshots(client: PGlite) {
  // `next build` loads the app to pre-render pages: it must never write over the real data
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  let lastLsn = "";
  let saving = false;
  const save = async () => {
    if (saving) return;
    saving = true;
    try {
      // the write-ahead-log position only moves when something was written
      const r = await client.query<{ lsn: string }>("select pg_current_wal_insert_lsn()::text as lsn");
      const lsn = r.rows[0]?.lsn ?? "";
      if (lsn !== lastLsn) {
        const blob = await client.dumpDataDir("gzip");
        const tmp = `${SNAPSHOT}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, Buffer.from(await blob.arrayBuffer()));
        fs.renameSync(tmp, SNAPSHOT);
        lastLsn = lsn;
      }
    } catch (err) {
      console.error("database snapshot failed:", err);
    } finally {
      saving = false;
    }
  };
  setInterval(save, SAVE_EVERY_MS).unref();
}

const pg = DATABASE_URL ? (g.__presencePg ??= createPg()) : null;
// one instance per server process (survives hot reloads in dev)
const fresh = !g.__presenceDb;
const inst = pg ? null : g.__presenceDb ?? (g.__presenceDb = create());
// re-wrap on every module load so hot reloads pick up schema changes (the Postgres client itself is shared)
export const db = pg ? pg.db : fresh ? inst!.db : drizzle({ client: inst!.client, schema });
// after a hot reload the schema may have grown: re-run the (idempotent) schema SQL
export const dbReady = pg ? pg.ready : fresh ? inst!.ready : inst!.ready.then(() => inst!.client.exec(SCHEMA_SQL)).then(() => undefined);
export { schema };
