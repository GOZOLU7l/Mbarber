import { execFileSync } from "node:child_process";
import postgres from "postgres";
import { BD_PRUEBAS, CLAVE_APP, URL_ADMIN, URL_SERVIDOR, esServidorLocal } from "./config";

/**
 * Crea una base de datos local y desechable, aplica las migraciones, los permisos del rol
 * de aplicación (davila_app), la marca «pruebas» y los datos de demostración.
 * Las pruebas se conectan con davila_app, igual que la aplicación.
 */
export default async function setup() {
  if (!esServidorLocal()) throw new Error("Las pruebas solo se ejecutan contra un PostgreSQL local.");
  if (!/^[a-z_][a-z0-9_]*$/.test(BD_PRUEBAS)) throw new Error("Nombre de base de pruebas inválido");
  const sql = postgres(URL_SERVIDOR, { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(`DROP DATABASE IF EXISTS ${BD_PRUEBAS} WITH (FORCE)`);
    await sql.unsafe(`CREATE DATABASE ${BD_PRUEBAS}`);
  } finally {
    await sql.end();
  }
  const entorno = {
    ...process.env,
    DATABASE_ADMIN_URL: URL_ADMIN,
    APP_DB_PASSWORD: CLAVE_APP,
    VERCEL_ENV: "",
  };
  const correr = (script: string, ...args: string[]) =>
    execFileSync(process.execPath, ["--import", "tsx", `scripts/${script}`, ...args], { env: entorno, stdio: "pipe" });
  correr("migrar.ts");
  correr("permisos.ts");
  correr("marcar-entorno.ts", "pruebas");
  correr("seed-demo.ts");
}
