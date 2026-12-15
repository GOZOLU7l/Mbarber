import "server-only";
import { db, type Consulta } from "@/lib/server/db";
import { ErrorApp } from "@/lib/server/errores";
import type { DiaDisponible, Hueco } from "@/lib/tipos";

export interface FiltroOferta {
  sedeId: string;
  servicioId: string;
  /** null = «Cualquier barbero»: todos los profesionales aptos de la sede. */
  barberoId: string | null;
}

const HORIZONTE_MAX_DIAS = 60;

/**
 * Días desde hoy hasta el último turno cargado (máx. 60), con cantidad de horas libres.
 * Las horas libres salen de barberia.disponibles; aquí no se inventa ninguna.
 */
export async function diasDisponibles(f: FiltroOferta, sql: Consulta = db()): Promise<DiaDisponible[]> {
  const filas = await sql<{ fecha: string; libres: number; atiende: boolean }[]>`
    WITH ofertas AS (
      SELECT b.id AS barbero_id, s.zona_horaria AS zona
      FROM barberia.barberos b
      JOIN barberia.sedes s ON s.id = b.sede_id AND s.activa
      JOIN barberia.barbero_servicio bs ON bs.barbero_id = b.id AND bs.activo
      JOIN barberia.servicios sv ON sv.id = bs.servicio_id AND sv.activo
      WHERE b.activo AND b.sede_id = ${f.sedeId} AND bs.servicio_id = ${f.servicioId}
        AND (${f.barberoId}::bigint IS NULL OR b.id = ${f.barberoId}::bigint)
    ),
    zona AS (SELECT zona_horaria AS z FROM barberia.sedes WHERE id = ${f.sedeId}),
    hoy AS (SELECT (now() AT TIME ZONE z)::date AS d FROM zona),
    ultimo AS (
      SELECT max((h.fin AT TIME ZONE o.zona)::date) AS d
      FROM barberia.horarios h JOIN ofertas o ON o.barbero_id = h.barbero_id WHERE h.fin > now()
    ),
    dias AS (
      SELECT g::date AS dia FROM hoy, ultimo,
        generate_series(hoy.d, LEAST(COALESCE(ultimo.d, hoy.d), hoy.d + ${HORIZONTE_MAX_DIAS - 1}::int), interval '1 day') g
    ),
    atiende AS (
      SELECT DISTINCT (h.inicio AT TIME ZONE o.zona)::date AS dia
      FROM barberia.horarios h JOIN ofertas o ON o.barbero_id = h.barbero_id WHERE h.fin > now()
    ),
    libres AS (
      SELECT d.dia, count(DISTINCT x.inicio)::int AS n
      FROM dias d CROSS JOIN ofertas o
      CROSS JOIN LATERAL barberia.disponibles(o.barbero_id, ${f.servicioId}::bigint, d.dia) x
      GROUP BY d.dia
    )
    SELECT d.dia::text AS fecha, COALESCE(l.n, 0) AS libres, (a.dia IS NOT NULL) AS atiende
    FROM dias d LEFT JOIN libres l USING (dia) LEFT JOIN atiende a USING (dia)
    ORDER BY d.dia`;
  return filas.map((r) => ({
    fecha: r.fecha,
    libres: r.libres,
    estado: r.libres > 0 ? "disponible" : r.atiende ? "completo" : "sin_atencion",
  }));
}

interface FilaGrilla {
  inicio: Date;
  libre: boolean;
  horarioId: string;
  barberoId: string;
  barberoNombre: string;
  precio: string;
  duracion: number;
  carga: number;
}

/**
 * Cuadrícula de un día: horas libres (según barberia.disponibles) y horas ocupadas
 * (sin datos de otras personas). Con «Cualquier barbero» se combinan profesionales,
 * se eliminan horas repetidas y se elige al candidato con menos citas activas ese día
 * y, a igualdad, el de menor id.
 */
export async function huecosDelDia(f: FiltroOferta, fecha: string, sql: Consulta = db()): Promise<Hueco[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new ErrorApp("datos_invalidos", 422, "Fecha inválida.");
  const filas = await sql<FilaGrilla[]>`
    WITH ofertas AS (
      SELECT b.id AS barbero_id, b.nombre, bs.precio, bs.duracion_min, s.zona_horaria AS zona
      FROM barberia.barberos b
      JOIN barberia.sedes s ON s.id = b.sede_id AND s.activa
      JOIN barberia.barbero_servicio bs ON bs.barbero_id = b.id AND bs.activo
      JOIN barberia.servicios sv ON sv.id = bs.servicio_id AND sv.activo
      WHERE b.activo AND b.sede_id = ${f.sedeId} AND bs.servicio_id = ${f.servicioId}
        AND (${f.barberoId}::bigint IS NULL OR b.id = ${f.barberoId}::bigint)
    ),
    grilla AS (
      SELECT o.barbero_id, h.id AS horario_id, t.hora AS inicio
      FROM ofertas o
      JOIN barberia.horarios h ON h.barbero_id = o.barbero_id
      CROSS JOIN LATERAL generate_series(h.inicio, h.fin - make_interval(mins => o.duracion_min),
                                         interval '30 minutes') AS t(hora)
      WHERE (t.hora AT TIME ZONE o.zona)::date = ${fecha}::date AND t.hora > now()
    ),
    libres AS (
      SELECT o.barbero_id, d.horario_id, d.inicio
      FROM ofertas o CROSS JOIN LATERAL barberia.disponibles(o.barbero_id, ${f.servicioId}::bigint, ${fecha}::date) d
    ),
    carga AS (
      SELECT c.barbero_id, count(*)::int AS n
      FROM barberia.citas c JOIN ofertas o ON o.barbero_id = c.barbero_id
      WHERE c.estado IN ('agendada','confirmada') AND (c.inicio AT TIME ZONE o.zona)::date = ${fecha}::date
      GROUP BY c.barbero_id
    )
    SELECT g.inicio, (l.inicio IS NOT NULL) AS libre, g.horario_id::text AS "horarioId",
           g.barbero_id::text AS "barberoId", o.nombre AS "barberoNombre", o.precio::text AS precio,
           o.duracion_min AS duracion, COALESCE(ca.n, 0) AS carga
    FROM grilla g
    JOIN ofertas o ON o.barbero_id = g.barbero_id
    LEFT JOIN libres l ON l.barbero_id = g.barbero_id AND l.horario_id = g.horario_id AND l.inicio = g.inicio
    LEFT JOIN carga ca ON ca.barbero_id = g.barbero_id
    ORDER BY g.inicio, libre DESC, carga, g.barbero_id`;

  const porHora = new Map<number, Hueco>();
  for (const r of filas) {
    const clave = r.inicio.getTime();
    if (porHora.has(clave)) continue; // el primero ya es el mejor candidato (libre, menor carga, menor id)
    const fin = new Date(clave + r.duracion * 60_000);
    porHora.set(
      clave,
      r.libre
        ? {
            inicio: r.inicio.toISOString(),
            fin: fin.toISOString(),
            libre: true,
            horarioId: r.horarioId,
            barberoId: r.barberoId,
            barberoNombre: r.barberoNombre,
            precio: r.precio,
            duracion: r.duracion,
          }
        : { inicio: r.inicio.toISOString(), fin: fin.toISOString(), libre: false, horarioId: null, barberoId: null, barberoNombre: null, precio: null, duracion: null },
    );
  }
  return [...porHora.values()];
}

/** Comprueba que el inicio exacto está en la cuadrícula ofrecida y libre para ese turno. */
export async function huecoOfrecido(
  sql: Consulta,
  d: { barberoId: string; servicioId: string; horarioId: string; inicio: Date },
): Promise<{ precio: string; fin: Date } | null> {
  const [fila] = await sql<{ precio: string; fin: Date }[]>`
    SELECT x.precio::text AS precio, x.fin
    FROM barberia.barberos b
    JOIN barberia.sedes s ON s.id = b.sede_id
    CROSS JOIN LATERAL barberia.disponibles(b.id, ${d.servicioId}::bigint,
                                            (${d.inicio}::timestamptz AT TIME ZONE s.zona_horaria)::date) x
    WHERE b.id = ${d.barberoId}::bigint AND x.horario_id = ${d.horarioId}::bigint AND x.inicio = ${d.inicio}::timestamptz`;
  return fila ?? null;
}

/** ¿Hay una cita activa del barbero que se cruza con [inicio, inicio+minutos)? */
export async function hayCruce(sql: Consulta, barberoId: string, inicio: Date, minutos: number, exceptoCita?: string) {
  const [fila] = await sql<{ existe: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM barberia.citas c
      WHERE c.barbero_id = ${barberoId}::bigint AND c.estado <> 'cancelada'
        AND (${exceptoCita ?? null}::bigint IS NULL OR c.id <> ${exceptoCita ?? null}::bigint)
        AND c.inicio < ${inicio}::timestamptz + make_interval(mins => ${minutos}::int)
        AND c.fin > ${inicio}::timestamptz) AS existe`;
  return fila?.existe ?? false;
}
