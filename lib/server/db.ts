import "server-only";
import postgres from "postgres";
import { env } from "@/lib/env";

// Cliente reutilizable entre invocaciones de la misma instancia (Vercel Fluid / Node).
// DATABASE_URL: pooler de TRANSACCIONES de Supabase (puerto 6543) con el rol davila_app.
// prepare:false es obligatorio con el pooler de transacciones.
const globalParaDb = globalThis as unknown as { __davilaSql?: postgres.Sql };

function esLocal(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export function db(): postgres.Sql {
  if (globalParaDb.__davilaSql) return globalParaDb.__davilaSql;
  const url = env().DATABASE_URL;
  const sql = postgres(url, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 10,
    ssl: esLocal(url) ? false : "require",
    onnotice: () => {},
    connection: { application_name: "davilabarber" },
  });
  globalParaDb.__davilaSql = sql;
  return sql;
}

export type Tx = postgres.TransactionSql;
export type Consulta = postgres.Sql | postgres.TransactionSql;
