import { pgTable, text, timestamp, boolean, integer, real, jsonb, customType } from "drizzle-orm/pg-core";
import type { BrainData } from "@/lib/brain";

// ---- Better Auth tables (property names must match Better Auth's field names)
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ---- Presence
/** One Brand Brain per user: everything every other feature reads from. */
export const brain = pgTable("brain", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<BrainData>().notNull(),
  plan: text("plan").notNull().default("free"), // free | starter | pro | studio (older rows: pro_avatar, team)
  bonusCredits: integer("bonus_credits").notNull().default(0), // extra credits (gifts, top-ups); never expire
  publisherProfileId: text("publisher_profile_id"), // this user's profile at the posting service (Zernio)
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** A social account the user connected through the posting service. id = the service's account id. */
export const socialAccount = pgTable("social_account", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // instagram | linkedin | twitter | youtube | tiktok | threads | facebook
  username: text("username").notNull().default(""),
  active: boolean("active").notNull().default(true),
  connectedAt: timestamp("connected_at").notNull().defaultNow(),
});

export const idea = pgTable("idea", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  hook: text("hook").notNull().default(""),
  angle: text("angle").notNull().default(""),      // what the piece should say, in a sentence or two
  pillar: text("pillar").notNull().default(""),
  type: text("type").notNull().default("lesson"),  // lesson | contrarian | howto | story | bts | myth | mistake | list | prediction | case
  format: text("format").notNull().default("linkedin"),
  source: text("source").notNull().default("brain"), // brain | ai | mined | performance | manual
  status: text("status").notNull().default("new"),   // new | used | dismissed
  week: text("week").notNull(),                       // ISO week the board belongs to, e.g. 2026-W47
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type DraftData = {
  hooks?: string[];
  slides?: Slide[];
  quote?: { text: string; attribution?: string; layout?: "headshot" | "bigidea" };
  flags?: string[];               // claims that need the user's confirmation, banned phrases found
  check?: { soundsLikeThem?: string; issues?: string[] };
  aspect?: "4:5" | "1:1";
  edits?: { at: string; instruction: string }[];
  writtenBy?: string;             // model name or "template"
  metrics?: { impressions?: number; likes?: number; comments?: number; shares?: number; views?: number; reach?: number; saves?: number; enteredAt?: string; source?: "manual" | "zernio" };
  projectId?: string;             // the video project a script, quote or video post came from
  clip?: number;                  // video posts: which clip of that project (1-based)
  targets?: string[];             // connected social account ids to publish to
  autoPost?: boolean;             // publish automatically at scheduledAt
  autopilot?: string;             // ISO week the weekly autopilot drafted this for (waits for approval)
  publish?: PublishState;
};
export type PublishState = {
  provider: "zernio";
  status: "queued" | "publishing" | "published" | "partial" | "failed";
  postId?: string;
  at?: string;                     // when we sent it
  error?: string;
  attempts?: number;
  results?: { accountId: string; platform: string; status: string; url?: string; error?: string }[];
  syncedAt?: string;               // last analytics sync
};
export type Slide = { layout: SlideLayout; title: string; body: string; kicker?: string };
export type SlideLayout = "cover" | "tip" | "beforeafter" | "framework" | "quote" | "stat" | "cta";

/** A piece of content in any format. */
export const draft = pgTable("draft", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  ideaId: text("idea_id"),
  kind: text("kind").notNull(), // linkedin | x | thread | instagram | carousel | quote | script
  title: text("title").notNull().default(""),
  body: text("body").notNull().default(""),
  original: text("original").notNull().default(""), // first version shown, for edit distance
  data: jsonb("data").$type<DraftData>().notNull().default({}),
  pillar: text("pillar").notNull().default(""),
  ideaType: text("idea_type").notNull().default(""),
  status: text("status").notNull().default("draft"), // draft | approved | scheduled | posted
  scheduledAt: timestamp("scheduled_at"),
  postedAt: timestamp("posted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** A video job (talking head or long video → clips), run by the engine. */
export const project = pgTable("project", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  status: text("status").notNull().default("waiting_upload"), // waiting_upload | queued | running | done | failed
  stage: text("stage"),
  error: text("error"),
  captionStyle: text("caption_style").notNull().default("karaoke"),
  language: text("language").notNull().default("auto"),
  brief: text("brief").notNull().default(""),
  editType: text("edit_type").notNull().default("talking_pro"), // talking_pro | clips
  sourceFiles: jsonb("source_files").$type<string[]>().notNull().default([]),
  aspect: text("aspect").notNull().default("4:5"),
  formats: jsonb("formats").$type<Record<string, string>>().notNull().default({}), // extra aspect -> waiting|running|done|failed
  musicMood: text("music_mood").notNull().default("chill"),
  brand: jsonb("brand").$type<Record<string, unknown>>().notNull().default({}),
  plan: jsonb("plan").$type<Record<string, unknown>>(),
  template: text("template"),                                                   // lib/editTemplates.ts id
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}), // promo/launch/ugc text
  referenceFile: text("reference_file"),                                        // a reel whose style to copy // the edit plan Pip made from the user's brief (lib/videoPlan.ts)
  draftId: text("draft_id"),
  durationSec: real("duration_sec"),
  keep: boolean("keep").notNull().default(false),
  reviewToken: text("review_token"),                                            // share-for-review link; null = off
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Timestamped notes left by people the video was shared with for review (no account needed). */
export const reviewComment = pgTable("review_comment", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => project.id, { onDelete: "cascade" }),
  clipIdx: integer("clip_idx").notNull().default(0),
  atSec: real("at_sec").notNull().default(0),
  name: text("name").notNull().default(""),
  body: text("body").notNull(),
  done: boolean("done").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const clip = pgTable("clip", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => project.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  file: text("file").notNull(),
  hook: text("hook"),
  title: text("title"),
  why: text("why"),
  seconds: real("seconds"),
  meta: jsonb("meta"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Every metered action: AI calls (tokens + cost) and plan-limited creations. */
export const usage = pgTable("usage", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  month: text("month").notNull(), // 2026-11
  kind: text("kind").notNull(),   // ai | post | carousel | video | quote
  detail: text("detail").notNull().default(""),
  model: text("model"),
  tokensIn: integer("tokens_in").notNull().default(0),
  tokensOut: integer("tokens_out").notNull().default(0),
  costUsd: real("cost_usd").notNull().default(0),
  credits: integer("credits").notNull().default(0),       // credits this action used
  fromBonus: integer("from_bonus").notNull().default(0),  // of which taken from bonus credits
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Webhook deliveries already handled (the posting service may deliver an event more than once). */
export const webhookEvent = pgTable("webhook_event", {
  id: text("id").primaryKey(),
  receivedAt: timestamp("received_at").notNull().defaultNow(),
});

export type ChatMessage = { role: "user" | "assistant"; content: string; at: string; intent?: string; href?: string; files?: { name: string; kind: string }[] };
/** Conversations with Pip (the Claude-style chat page). */
export const chat = pgTable("chat", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("New chat"),
  messages: jsonb("messages").$type<ChatMessage[]>().notNull().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Raw bytes (postgres-js gives a Buffer, PGlite a Uint8Array). */
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
  toDriver: (v) => v,
});

/** Small user files kept in the database so every server sees them (headshot, logo, attached documents and images). */
export const storedFile = pgTable("stored_file", {
  key: text("key").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  mime: text("mime").notNull().default("application/octet-stream"),
  size: integer("size").notNull().default(0),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
