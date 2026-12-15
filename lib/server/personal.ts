import "server-only";
import { redirect } from "next/navigation";
import { db, type Consulta } from "@/lib/server/db";
import { ErrorApp } from "@/lib/server/errores";
import { clienteSupabaseServidor } from "@/lib/supabase/server";

export interface Actor {
  perfilId: string;
  authUserId: string;
  nombre: string;
  rol: "admin" | "barbero";
  barberoId: string | null;
}

/** Busca el perfil interno activo vinculado al usuario de Supabase Auth. */
export async function actorPorUsuario(authUserId: string, sql: Consulta = db()): Promise<Actor | null> {
  if (!/^[0-9a-f-]{36}$/i.test(authUserId)) return null;
  const [p] = await sql<Actor[]>`
    SELECT id::text AS "perfilId", auth_user_id::text AS "authUserId", nombre, rol, barbero_id::text AS "barberoId"
    FROM barberia.perfiles WHERE auth_user_id = ${authUserId}::uuid AND activo`;
  return p ?? null;
}

/** Identidad validada en el servidor en cada operación (no basta con el proxy). */
export async function obtenerActor(): Promise<Actor | null> {
  const supabase = await clienteSupabaseServidor();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (typeof sub !== "string") return null;
  return actorPorUsuario(sub);
}

/** Para páginas: redirige al login si no hay sesión o perfil activo. */
export async function requerirActorPagina(roles: Actor["rol"][] = ["admin", "barbero"]): Promise<Actor> {
  const actor = await obtenerActor();
  if (!actor) redirect("/admin/login?motivo=perfil");
  if (!roles.includes(actor.rol)) redirect("/admin?motivo=permiso");
  return actor;
}

/** Para acciones y API: lanza error si no hay permiso. */
export async function requerirActor(roles: Actor["rol"][] = ["admin", "barbero"]): Promise<Actor> {
  const actor = await obtenerActor();
  if (!actor) throw new ErrorApp("no_autorizado", 401, "Inicia sesión.");
  if (!roles.includes(actor.rol)) throw new ErrorApp("prohibido", 403, "No tienes permiso para esta acción.");
  return actor;
}

/** Un barbero solo opera sobre sus propias citas. */
export async function verificarAccesoCita(actor: Actor, citaId: string, sql: Consulta = db()): Promise<void> {
  if (actor.rol === "admin") return;
  const [c] = await sql<{ barberoId: string }[]>`SELECT barbero_id::text AS "barberoId" FROM barberia.citas WHERE id = ${citaId}::bigint`;
  if (!c || c.barberoId !== actor.barberoId) throw new ErrorApp("prohibido", 403, "No tienes acceso a esta cita.");
}
