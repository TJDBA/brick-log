import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dataDir = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.join(process.cwd(), "data");
mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, "lego.db"));
db.exec("pragma journal_mode = WAL");
db.exec("pragma busy_timeout = 5000");
db.exec("create table if not exists schema_migrations (name text primary key)");
const done = new Set(db.prepare("select name from schema_migrations").all().map((row) => row.name));
const files = readdirSync("migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort();

for (const file of files) {
  if (done.has(file)) continue;
  db.exec("begin");
  try {
    db.exec(readFileSync(path.join("migrations", file), "utf8"));
    db.prepare("insert into schema_migrations (name) values (?)").run(file);
    db.exec("commit");
    console.log(`migrate: applied ${file}`);
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

db.close();
console.log(`migrate: ready ${path.join(dataDir, "lego.db")}`);
