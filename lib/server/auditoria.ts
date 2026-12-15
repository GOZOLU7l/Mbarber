import "server-only";
import { db, type Consulta } from "@/lib/server/db";

export async function auditar(
  datos: {
    actor: "cliente" | "personal" | "sistema";
    actorId?: string | null;
    accion: string;
    entidad: string;
    entidadId?: string | null;
    detalle?: Record<string, unknown>;
  },
  sql: Consulta = db(),
): Promise<void> {
  await sql`
    INSERT INTO barberia.auditoria (actor, actor_id, accion, entidad, entidad_id, detalle)
    VALUES (${datos.actor}, ${datos.actorId ?? null}, ${datos.accion}, ${datos.entidad},
            ${datos.entidadId ?? null}, ${sql.json((datos.detalle ?? {}) as never)})`;
}
