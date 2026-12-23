/**
 * SQLite schema migrations
 *
 * 设计文档：../design.md §9（手写 migration，不用 ORM）
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import type { DatabaseSync } from "node:sqlite";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = join(__dirname, "schema.sql");

/** 当前 schema 版本号。变更 schema 时递增。 */
export const CURRENT_VERSION = 2;

/**
 * 跑所有未应用的 migration。
 *
 * v1: 直接 exec schema.sql（CREATE TABLE IF NOT EXISTS）+ 写 schema_migrations
 *
 * v2: 追加可空的计价快照，不为历史消费推测参考价格。
 */
export function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  db.exec("BEGIN IMMEDIATE");
  try {
    const applied = (version: number) => db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(version);
    const mark = db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)");
    if (!applied(1)) {
      db.exec(readFileSync(SCHEMA_PATH, "utf8"));
      mark.run(1, Date.now());
    }
    if (!applied(CURRENT_VERSION)) {
      db.exec("ALTER TABLE costs ADD COLUMN billing TEXT");
      mark.run(CURRENT_VERSION, Date.now());
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
