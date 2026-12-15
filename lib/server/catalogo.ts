import "server-only";
import { db, type Consulta } from "@/lib/server/db";
import type { BarberoCat, Catalogo, SedeCat } from "@/lib/tipos";

/** Sedes activas, y solo personal activo con al menos una oferta activa de un servicio activo. */
export async function obtenerCatalogo(sql: Consulta = db()): Promise<Catalogo> {
  const sedes = await sql<SedeCat[]>`
    SELECT id::text, nombre, direccion, zona_horaria AS zona, telefono_contacto AS telefono, mapa_url AS "mapaUrl"
    FROM barberia.sedes WHERE activa ORDER BY id`;
  const filas = await sql<
    {
      barberoId: string;
      sedeId: string;
      nombre: string;
      especialidad: string | null;
      fotoUrl: string | null;
      servicioId: string;
      servicio: string;
      descripcion: string | null;
      imagenUrl: string | null;
      precio: string;
      duracion: number;
    }[]
  >`
    SELECT b.id::text AS "barberoId", b.sede_id::text AS "sedeId", b.nombre, b.especialidad, b.foto_url AS "fotoUrl",
           sv.id::text AS "servicioId", sv.nombre AS servicio, sv.descripcion, sv.imagen_url AS "imagenUrl",
           bs.precio::text AS precio, bs.duracion_min AS duracion
    FROM barberia.barberos b
    JOIN barberia.sedes s ON s.id = b.sede_id AND s.activa
    JOIN barberia.barbero_servicio bs ON bs.barbero_id = b.id AND bs.activo
    JOIN barberia.servicios sv ON sv.id = bs.servicio_id AND sv.activo
    WHERE b.activo
    ORDER BY b.id, sv.id`;
  const barberos = new Map<string, BarberoCat>();
  for (const f of filas) {
    let b = barberos.get(f.barberoId);
    if (!b) {
      b = { id: f.barberoId, sedeId: f.sedeId, nombre: f.nombre, especialidad: f.especialidad, fotoUrl: f.fotoUrl, ofertas: [] };
      barberos.set(f.barberoId, b);
    }
    b.ofertas.push({
      servicioId: f.servicioId,
      nombre: f.servicio,
      descripcion: f.descripcion,
      imagenUrl: f.imagenUrl,
      precio: f.precio,
      duracion: f.duracion,
    });
  }
  return { sedes, barberos: [...barberos.values()] };
}
