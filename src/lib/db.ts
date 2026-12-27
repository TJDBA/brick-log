import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

type SqlValue = string | number | bigint | null | Uint8Array;

const cache = globalThis as unknown as { brickLogDb?: DatabaseSync };

export function dataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), "data");
}

export function databasePath(): string {
  return path.join(dataDir(), "lego.db");
}

function normalize(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") return value;
  if (value instanceof Uint8Array) return value;
  if (Buffer.isBuffer(value)) return value;
  throw new Error("Unsupported SQLite value");
}

function bind(text: string, params: unknown[]): { sql: string; values: SqlValue[] } {
  const values: SqlValue[] = [];
  const sql = text.replace(/\$(\d+)/g, (_match, index: string) => {
    values.push(normalize(params[Number(index) - 1]));
    return "?";
  });
  return { sql, values };
}

function openDatabase(): DatabaseSync {
  mkdirSync(dataDir(), { recursive: true });
  const db = new DatabaseSync(databasePath());
  db.exec("pragma journal_mode = WAL");
  db.exec("pragma foreign_keys = ON");
  db.exec("pragma busy_timeout = 5000");
  db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set(
    db.prepare("select name from schema_migrations").all().map((row) => String((row as { name: string }).name)),
  );
  const files = readdirSync(path.join(process.cwd(), "migrations"))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (done.has(file)) continue;
    const migration = readFileSync(path.join(process.cwd(), "migrations", file), "utf8");
    db.exec("begin");
    try {
      db.exec(migration);
      db.prepare("insert into schema_migrations (name) values (?)").run(file);
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
  return db;
}

function database(): DatabaseSync {
  cache.brickLogDb ??= openDatabase();
  return cache.brickLogDb;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const { sql: statement, values } = bind(text, params);
  const prepared = database().prepare(statement);
  const returnsRows = /^\s*(select|with)\b/i.test(statement) || /\breturning\b/i.test(statement);
  if (returnsRows) return prepared.all(...values) as T[];
  prepared.run(...values);
  return [];
}
