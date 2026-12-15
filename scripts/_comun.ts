// Utilidades compartidas por los scripts de administración (no se usan en Vercel).
import postgres from "postgres";
import { existsSync } from "node:fs";

export function cargarEnv(): void {
  for (const archivo of [".env.local", ".env"]) {
    if (existsSync(archivo)) {
      process.loadEnvFile(archivo);
      return;
    }
  }
}

export function esLocal(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/** Conexión de administración: DATABASE_ADMIN_URL (conexión directa o pooler de sesión). */
export function conexionAdmin(): postgres.Sql {
  cargarEnv();
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    console.error(
      "Falta DATABASE_ADMIN_URL. Usa la conexión directa o el pooler de sesión (puerto 5432) " +
        "con el usuario postgres. No uses esta cadena en Vercel.",
    );
    process.exit(1);
  }
  return postgres(url, {
    max: 1,
    prepare: false,
    ssl: esLocal(url) ? false : "require",
    onnotice: () => {},
    connect_timeout: 15,
  });
}

export function argumento(indice: number): string | undefined {
  return process.argv.slice(2).filter((a) => !a.startsWith("--"))[indice];
}

export function bandera(nombre: string): boolean {
  return process.argv.includes(`--${nombre}`);
}
