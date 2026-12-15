import "server-only";
import { cookies } from "next/headers";
import { appUrl } from "@/lib/env";
import { db, type Consulta } from "@/lib/server/db";
import { ErrorApp } from "@/lib/server/errores";
import { esTokenValido, hmacHex, sha256Hex, tokenAleatorio } from "@/lib/server/cripto";

export const COOKIE_SESION = "db_sesion";
const DURACION_SESION_MIN = 120;

export interface SesionReserva {
  id: string;
  enlaceId: string;
  alcance: "reserva" | "gestion";
  clienteId: string;
  clienteNombre: string;
  /** Cita creada con esta sesión (reserva) o cita a gestionar (gestión). */
  citaId: string | null;
  enlaceVence: Date;
  enlaceUsado: Date | null;
  tokenHash: string;
}

/**
 * Canjea el token del enlace (recibido por POST, nunca por GET) por una sesión con cookie.
 * No consume el enlace: el consumo ocurre al confirmar la transacción de reserva.
 */
export async function canjearToken(token: unknown, sql: Consulta = db()): Promise<{ sesionId: string; alcance: string }> {
  if (!esTokenValido(token)) throw new ErrorApp("enlace_invalido", 410, "El enlace no es válido.");
  const hash = sha256Hex(token);
  const [enlace] = await sql<{ id: string; alcance: "reserva" | "gestion"; vence: Date; usado: Date | null }[]>`
    SELECT id::text, alcance, vence_en AS vence, usado_en AS usado
    FROM barberia.enlaces_reserva WHERE token_hash = ${hash}`;
  if (!enlace) throw new ErrorApp("enlace_invalido", 410, "El enlace no es válido.");
  if (enlace.vence <= new Date()) throw new ErrorApp("sesion_vencida", 410, "El enlace venció.");
  if (enlace.usado) {
    // Si ya se reservó con este enlace, se permite volver a ver la cita en una sesión nueva.
    const [previa] = await sql`SELECT 1 FROM barberia.sesiones_reserva WHERE enlace_id = ${enlace.id} AND cita_id IS NOT NULL`;
    if (!previa) throw new ErrorApp("enlace_invalido", 410, "El enlace ya se utilizó.");
  }
  const sesionId = tokenAleatorio();
  await sql`
    INSERT INTO barberia.sesiones_reserva (sesion_hash, enlace_id, cita_id, vence_en)
    VALUES (${hmacHex(sesionId, "sesion")}, ${enlace.id},
            (SELECT cita_id FROM barberia.sesiones_reserva WHERE enlace_id = ${enlace.id} AND cita_id IS NOT NULL LIMIT 1),
            now() + make_interval(mins => ${DURACION_SESION_MIN}))`;
  return { sesionId, alcance: enlace.alcance };
}

export async function fijarCookieSesion(sesionId: string): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE_SESION, sesionId, {
    httpOnly: true,
    secure: appUrl().protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: DURACION_SESION_MIN * 60,
  });
}

export async function borrarCookieSesion(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE_SESION);
}

/** Lee la sesión de la cookie. Devuelve null si no existe o venció. */
export async function leerSesion(sql: Consulta = db()): Promise<SesionReserva | null> {
  const jar = await cookies();
  const valor = jar.get(COOKIE_SESION)?.value;
  if (!valor || !esTokenValido(valor)) return null;
  return leerSesionPorId(valor, sql);
}

export async function leerSesionPorId(sesionId: string, sql: Consulta = db()): Promise<SesionReserva | null> {
  const [s] = await sql<
    {
      id: string;
      enlaceId: string;
      alcance: "reserva" | "gestion";
      clienteId: string;
      clienteNombre: string;
      citaSesion: string | null;
      citaEnlace: string | null;
      enlaceVence: Date;
      enlaceUsado: Date | null;
      tokenHash: string;
    }[]
  >`
    SELECT s.id::text, e.id::text AS "enlaceId", e.alcance, cl.id::text AS "clienteId", cl.nombre AS "clienteNombre",
           s.cita_id::text AS "citaSesion", e.cita_id::text AS "citaEnlace",
           e.vence_en AS "enlaceVence", e.usado_en AS "enlaceUsado", e.token_hash AS "tokenHash"
    FROM barberia.sesiones_reserva s
    JOIN barberia.enlaces_reserva e ON e.id = s.enlace_id
    JOIN barberia.clientes cl ON cl.id = e.cliente_id
    WHERE s.sesion_hash = ${hmacHex(sesionId, "sesion")} AND s.vence_en > now()`;
  if (!s) return null;
  return {
    id: s.id,
    enlaceId: s.enlaceId,
    alcance: s.alcance,
    clienteId: s.clienteId,
    clienteNombre: s.clienteNombre,
    citaId: s.alcance === "gestion" ? s.citaEnlace : s.citaSesion,
    enlaceVence: s.enlaceVence,
    enlaceUsado: s.enlaceUsado,
    tokenHash: s.tokenHash,
  };
}

export function puedeReservar(s: SesionReserva): boolean {
  return s.alcance === "reserva" && !s.enlaceUsado && s.enlaceVence > new Date() && !s.citaId;
}

export function puedeGestionar(s: SesionReserva): boolean {
  return s.alcance === "gestion" && !s.enlaceUsado && s.enlaceVence > new Date() && !!s.citaId;
}

export async function exigirSesion(sql: Consulta = db()): Promise<SesionReserva> {
  const s = await leerSesion(sql);
  if (!s) {
    throw new ErrorApp("sesion_vencida", 401, "Tu sesión venció. Pide un enlace nuevo por WhatsApp.");
  }
  return s;
}
