import "server-only";
import { db, type Consulta } from "@/lib/server/db";
import { ErrorApp } from "@/lib/server/errores";

/**
 * Límite persistente por ventana fija. Funciona entre instancias porque vive en PostgreSQL.
 * @param clave  p. ej. "sesion:ip:<huella>"
 */
export async function limitar(clave: string, maximo: number, ventanaSeg: number, sql: Consulta = db()): Promise<void> {
  const [fila] = await sql<{ contador: number }[]>`
    INSERT INTO barberia.limites_solicitudes (clave, ventana, contador)
    VALUES (${clave}, to_timestamp(floor(extract(epoch FROM now()) / ${ventanaSeg}) * ${ventanaSeg}), 1)
    ON CONFLICT (clave, ventana) DO UPDATE SET contador = barberia.limites_solicitudes.contador + 1
    RETURNING contador`;
  if ((fila?.contador ?? 0) > maximo) {
    throw new ErrorApp("limite", 429, "Demasiados intentos. Espera unos minutos y vuelve a intentar.");
  }
  // Limpieza ocasional de ventanas antiguas.
  if (Math.random() < 0.02) {
    await sql`DELETE FROM barberia.limites_solicitudes WHERE ventana < now() - interval '1 day'`;
  }
}
