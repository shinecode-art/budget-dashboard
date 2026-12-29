import { mkdirSync } from "node:fs";

export type Db = {
  query<T>(sql: string, values?: unknown[]): Promise<T[]>;
  /** Several statements, without values. */
  exec(sql: string): Promise<unknown>;
  close(): Promise<void>;
};

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS categories (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('spending', 'income')),
    budget bigint CHECK (budget > 0),
    -- One per kind. It takes over the transactions of a deleted category, so it can't be deleted itself.
    fallback boolean NOT NULL DEFAULT false
  );
  CREATE UNIQUE INDEX IF NOT EXISTS categories_name ON categories (kind, lower(name));

  CREATE TABLE IF NOT EXISTS transactions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    day date NOT NULL,
    description text NOT NULL,
    -- In sen. Negative for a refund.
    amount bigint NOT NULL CHECK (amount <> 0),
    category_id integer NOT NULL REFERENCES categories,
    import_key text UNIQUE,
    -- The description without numbers and punctuation: "GRAB*8812 KL" and "GRAB*9034 KL" are the same shop
    merchant text GENERATED ALWAYS AS
      (btrim(regexp_replace(lower(description), '[[:digit:][:space:][:punct:]]+', ' ', 'g'))) STORED
  );
  CREATE INDEX IF NOT EXISTS transactions_day ON transactions (day);
  CREATE INDEX IF NOT EXISTS transactions_category ON transactions (category_id);
  CREATE INDEX IF NOT EXISTS transactions_merchant ON transactions (merchant, id);

  INSERT INTO categories (name, kind, fallback)
  SELECT * FROM (VALUES
    ('Food', 'spending', false), ('Transport', 'spending', false), ('Housing', 'spending', false),
    ('Bills', 'spending', false), ('Shopping', 'spending', false), ('Health', 'spending', false),
    ('Fun', 'spending', false), ('Other spending', 'spending', true),
    ('Salary', 'income', false), ('Other income', 'income', true)) AS first
  WHERE NOT EXISTS (SELECT 1 FROM categories);
`;

/** With an address, a PostgreSQL server. Without one, PostgreSQL running inside this process and saving to a folder. */
export async function connect(url?: string, folder?: string): Promise<Db> {
  let db: Db;
  if (url) {
    const { Pool } = (await import("pg")).default;
    const pool = new Pool({ connectionString: url, max: 5 });
    pool.on("error", (e) => console.error("Database connection lost:", e.message)); // the next query reconnects
    db = {
      query: async <T>(sql: string, values?: unknown[]) => (await pool.query(sql, values)).rows as T[],
      exec: (sql) => pool.query(sql),
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    if (folder) mkdirSync(folder, { recursive: true });
    const lite = await PGlite.create(folder);
    db = {
      query: async <T>(sql: string, values?: unknown[]) => (await lite.query<T>(sql, values)).rows,
      exec: (sql) => lite.exec(sql),
      close: () => lite.close(),
    };
  }
  await db.exec(SCHEMA);
  return db;
}

// Kept on globalThis, because development mode reloads this file and the folder allows only one connection
const store = globalThis as { budgetDb?: Promise<Db> };

export async function getDb(): Promise<Db> {
  if (process.env.NEXT_PUBLIC_DEMO) return (await import("./demo.ts")).demoDb();
  store.budgetDb ??= connect(process.env.DATABASE_URL, process.env.DATA_DIR ?? "data/postgres").catch((e) => {
    store.budgetDb = undefined; // try again on the next request
    throw e;
  });
  return store.budgetDb;
}
