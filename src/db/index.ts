import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

let cachedDb: Database | null = null;

export function getDb(): Database {
  if (cachedDb) {
    return cachedDb;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Set it in .env.local before querying Postgres."
    );
  }

  const client = postgres(connectionString, {
    prepare: false,
    max: 10,
  });

  cachedDb = drizzle(client, { schema });
  return cachedDb;
}

export * from "./schema";
