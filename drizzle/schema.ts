import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

/** Durable server-side cache for the plain and time-synchronized LRCLIB variants. */
export const lyricsCache = mysqlTable("lyrics_cache", {
  cacheKey: varchar("cacheKey", { length: 64 }).primaryKey(),
  trackTitle: varchar("trackTitle", { length: 512 }).notNull(),
  artistName: varchar("artistName", { length: 512 }).notNull(),
  albumName: varchar("albumName", { length: 512 }),
  durationSeconds: int("durationSeconds").notNull().default(0),
  plainLyrics: text("plainLyrics"),
  syncedLyrics: text("syncedLyrics"),
  found: int("found").notNull().default(0),
  cachedAt: timestamp("cachedAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// TODO: Add your tables here
