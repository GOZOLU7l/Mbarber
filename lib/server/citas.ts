import "server-only";
import { db, type Consulta } from "@/lib/server/db";
import type { CitaResumen } from "@/lib/tipos";

interface FilaCita {
  id: string;
  estado: CitaResumen["estado"];
  version: number;
  inicio: Date;
  fin: Date;
  precio: string;
  barberoId: string;
  barberoNombre: string;
  fotoUrl: string | null;
  servicioId: string;
  servicioNombre: string;
  sedeId: string;
  sedeNombre: string;
  direccion: string;
  zona: string;
  clienteNombre: string;
  clienteId: string;
  whatsapp: string | null;
}

export interface CitaDetalle extends CitaResumen {
  clienteId: string;
  whatsapp: string | null;
}

export async function obtenerCita(citaId: string, sql: Consulta = db()): Promise<CitaDetalle | null> {
  const [f] = await sql<FilaCita[]>`
    SELECT c.id::text, c.estado, c.version, c.inicio, c.fin, c.precio_acordado::text AS precio,
           b.id::text AS "barberoId", b.nombre AS "barberoNombre", b.foto_url AS "fotoUrl",
           sv.id::text AS "servicioId", sv.nombre AS "servicioNombre",
           s.id::text AS "sedeId", s.nombre AS "sedeNombre", s.direccion, s.zona_horaria AS zona,
           cl.nombre AS "clienteNombre", cl.id::text AS "clienteId", cl.whatsapp
    FROM barberia.citas c
    JOIN barberia.barberos b ON b.id = c.barbero_id
    JOIN barberia.sedes s ON s.id = b.sede_id
    JOIN barberia.servicios sv ON sv.id = c.servicio_id
    JOIN barberia.clientes cl ON cl.id = c.cliente_id
    WHERE c.id = ${citaId}::bigint`;
  if (!f) return null;
  return {
    id: f.id,
    estado: f.estado,
    version: f.version,
    inicio: f.inicio.toISOString(),
    fin: f.fin.toISOString(),
    precio: f.precio,
    duracion: Math.round((f.fin.getTime() - f.inicio.getTime()) / 60000),
    barbero: { id: f.barberoId, nombre: f.barberoNombre, fotoUrl: f.fotoUrl },
    servicio: { id: f.servicioId, nombre: f.servicioNombre },
    sede: { id: f.sedeId, nombre: f.sedeNombre, direccion: f.direccion, zona: f.zona },
    cliente: { nombre: f.clienteNombre },
    clienteId: f.clienteId,
    whatsapp: f.whatsapp,
  };
}

/** Versión pública: sin ids internos del cliente ni su número. */
export function aResumen(c: CitaDetalle): CitaResumen {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { clienteId, whatsapp, ...resto } = c;
  return resto;
}
