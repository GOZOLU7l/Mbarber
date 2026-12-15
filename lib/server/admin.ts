import "server-only";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { ErrorApp, aErrorApp } from "@/lib/server/errores";
import { aCentimos, normalizarTelefono } from "@/lib/formato";
import { hayCruce, huecoOfrecido } from "@/lib/server/disponibilidad";
import { auditar } from "@/lib/server/auditoria";
import type { Actor } from "@/lib/server/personal";
import type { EstadoCita } from "@/lib/tipos";

const ZONA = "America/Lima";
const idTexto = z.string().regex(/^\d{1,18}$/);
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function exigirAdmin(actor: Actor) {
  if (actor.rol !== "admin") throw new ErrorApp("prohibido", 403, "Solo un administrador puede hacer esto.");
}

/** Barbero: solo su propio id. Admin: el filtro solicitado. */
function filtroBarbero(actor: Actor, pedido: string | null): string | null {
  // Defensa adicional: un barbero sin barbero_id no ve nada (la base ya lo impide con un CHECK).
  return actor.rol === "barbero" ? (actor.barberoId ?? "0") : pedido;
}

// ─── Panel ──────────────────────────────────────────────────────────────────
export type Periodo = "hoy" | "semana" | "mes";

export async function resumenPanel(actor: Actor, periodo: Periodo) {
  const barbero = filtroBarbero(actor, null);
  const dias = periodo === "hoy" ? 1 : periodo === "semana" ? 7 : 30;
  const [r] = await db()<
    {
      hoy: number;
      pendientes: number;
      confirmadas: number;
      atendidas: number;
      canceladas: number;
      noAsistio: number;
      valor: string;
    }[]
  >`
    WITH rango AS (
      SELECT ((now() AT TIME ZONE ${ZONA})::date - (${dias}::int - 1)) AS desde,
             (now() AT TIME ZONE ${ZONA})::date AS hasta
    ), c AS (
      SELECT ci.* FROM barberia.citas ci, rango
      WHERE (ci.inicio AT TIME ZONE ${ZONA})::date BETWEEN rango.desde AND rango.hasta
        AND (${barbero}::bigint IS NULL OR ci.barbero_id = ${barbero}::bigint)
    )
    SELECT
      (SELECT count(*)::int FROM barberia.citas ci WHERE (ci.inicio AT TIME ZONE ${ZONA})::date = (now() AT TIME ZONE ${ZONA})::date
         AND ci.estado <> 'cancelada' AND (${barbero}::bigint IS NULL OR ci.barbero_id = ${barbero}::bigint)) AS hoy,
      (SELECT count(*)::int FROM barberia.citas ci WHERE ci.estado = 'agendada' AND ci.inicio > now()
         AND (${barbero}::bigint IS NULL OR ci.barbero_id = ${barbero}::bigint)) AS pendientes,
      count(*) FILTER (WHERE estado = 'confirmada')::int AS confirmadas,
      count(*) FILTER (WHERE estado = 'atendida')::int AS atendidas,
      count(*) FILTER (WHERE estado = 'cancelada')::int AS canceladas,
      count(*) FILTER (WHERE estado = 'no_asistio')::int AS "noAsistio",
      COALESCE(sum(precio_acordado) FILTER (WHERE estado = 'atendida'), 0)::numeric(12,2)::text AS valor
    FROM c`;
  return r!;
}

export async function contadoresMensajes() {
  const [r] = await db()<{ pendientes: number; fallidos: number; inciertos: number; ayuda: number }[]>`
    SELECT
      (SELECT count(*)::int FROM barberia.mensajes_whatsapp WHERE estado = 'pendiente' AND tipo <> 'respuesta' AND NOT incierto)
      + (SELECT count(*)::int FROM barberia.mensajes_salida WHERE estado = 'pendiente' AND NOT incierto) AS pendientes,
      (SELECT count(*)::int FROM barberia.mensajes_whatsapp WHERE estado = 'fallido' AND creado_en > now() - interval '7 days')
      + (SELECT count(*)::int FROM barberia.mensajes_salida WHERE estado = 'fallido' AND creado_en > now() - interval '7 days') AS fallidos,
      (SELECT count(*)::int FROM barberia.mensajes_whatsapp WHERE incierto)
      + (SELECT count(*)::int FROM barberia.mensajes_salida WHERE incierto) AS inciertos,
      (SELECT count(*)::int FROM barberia.conversaciones WHERE ayuda_solicitada_en IS NOT NULL AND ayuda_atendida_en IS NULL) AS ayuda`;
  return r!;
}

// ─── Agenda ─────────────────────────────────────────────────────────────────
export const filtrosAgenda = z.object({
  vista: z.enum(["dia", "semana"]).default("dia"),
  fecha: fecha.optional(),
  sede: idTexto.optional(),
  barbero: idTexto.optional(),
  estado: z.enum(["agendada", "confirmada", "cancelada", "atendida", "no_asistio"]).optional(),
});
export type FiltrosAgenda = z.infer<typeof filtrosAgenda>;

export interface FilaAgenda {
  id: string;
  inicio: Date;
  fin: Date;
  estado: EstadoCita;
  version: number;
  precio: string;
  origen: string;
  barberoId: string;
  barbero: string;
  servicio: string;
  sede: string;
  zona: string;
  cliente: string;
  whatsapp: string | null;
  pasada: boolean;
}

export async function listarAgenda(actor: Actor, f: FiltrosAgenda, hoy: string) {
  const desde = f.fecha ?? hoy;
  const dias = f.vista === "semana" ? 7 : 1;
  const barbero = filtroBarbero(actor, f.barbero ?? null);
  return db()<FilaAgenda[]>`
    SELECT c.id::text, c.inicio, c.fin, c.estado, c.version, c.precio_acordado::text AS precio, c.origen,
           b.id::text AS "barberoId", b.nombre AS barbero, sv.nombre AS servicio, s.nombre AS sede, s.zona_horaria AS zona,
           cl.nombre AS cliente, cl.whatsapp, c.inicio <= now() AS pasada
    FROM barberia.citas c
    JOIN barberia.barberos b ON b.id = c.barbero_id
    JOIN barberia.sedes s ON s.id = b.sede_id
    JOIN barberia.servicios sv ON sv.id = c.servicio_id
    JOIN barberia.clientes cl ON cl.id = c.cliente_id
    WHERE (c.inicio AT TIME ZONE s.zona_horaria)::date BETWEEN ${desde}::date AND ${desde}::date + (${dias}::int - 1)
      AND (${f.sede ?? null}::bigint IS NULL OR s.id = ${f.sede ?? null}::bigint)
      AND (${barbero}::bigint IS NULL OR b.id = ${barbero}::bigint)
      AND (${f.estado ?? null}::text IS NULL OR c.estado = ${f.estado ?? null}::text)
    ORDER BY c.inicio, b.id`;
}

export async function opcionesFiltros(actor: Actor) {
  const sql = db();
  const sedes = await sql<{ id: string; nombre: string; zona: string; activa: boolean }[]>`
    SELECT id::text, nombre, zona_horaria AS zona, activa FROM barberia.sedes ORDER BY id`;
  const barberos = await sql<{ id: string; nombre: string; sedeId: string; activo: boolean }[]>`
    SELECT id::text, nombre, sede_id::text AS "sedeId", activo FROM barberia.barberos
    WHERE (${filtroBarbero(actor, null)}::bigint IS NULL OR id = ${filtroBarbero(actor, null)}::bigint)
    ORDER BY id`;
  const servicios = await sql<{ id: string; nombre: string; activo: boolean }[]>`
    SELECT id::text, nombre, activo FROM barberia.servicios ORDER BY id`;
  return { sedes, barberos, servicios };
}

// ─── Alta manual de citas en el local ───────────────────────────────────────
export const esquemaCitaLocal = z.object({
  barberoId: idTexto,
  servicioId: idTexto,
  horarioId: idTexto,
  inicio: z.iso.datetime({ offset: true }),
  precioEsperado: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/),
  clienteId: idTexto.optional(),
  nombre: z.string().trim().min(2).max(60).optional(),
  telefono: z.string().trim().max(20).optional(),
});

/**
 * Crea una cita recibida en el local con las mismas reglas de disponibilidad.
 * No inventa un remitente verificado: un cliente nuevo queda con origen «local»,
 * sin WhatsApp, y el teléfono dictado se guarda solo como contacto.
 */
export async function crearCitaLocal(actor: Actor, entrada: z.infer<typeof esquemaCitaLocal>): Promise<string> {
  const d = esquemaCitaLocal.parse(entrada);
  if (actor.rol === "barbero" && d.barberoId !== actor.barberoId) {
    throw new ErrorApp("prohibido", 403, "Solo puedes agendar citas contigo.");
  }
  if (!d.clienteId && !d.nombre) throw new ErrorApp("datos_invalidos", 422, "Indica el cliente.");
  const inicio = new Date(d.inicio);
  try {
    return await db().begin(async (tx) => {
      const [oferta] = await tx<{ precio: string; duracion: number; activa: boolean }[]>`
        SELECT bs.precio::text AS precio, bs.duracion_min AS duracion, (bs.activo AND b.activo) AS activa
        FROM barberia.barbero_servicio bs JOIN barberia.barberos b ON b.id = bs.barbero_id
        WHERE bs.barbero_id = ${d.barberoId}::bigint AND bs.servicio_id = ${d.servicioId}::bigint`;
      if (!oferta?.activa) throw new ErrorApp("oferta_inactiva", 409, "Ese servicio no está activo para este barbero.");
      if (aCentimos(oferta.precio) !== aCentimos(d.precioEsperado)) {
        throw new ErrorApp("tarifa_cambiada", 409, "La tarifa cambió. Revisa el nuevo importe.", { precio: oferta.precio });
      }
      if (inicio <= new Date()) throw new ErrorApp("hora_invalida", 422, "Elige una hora futura.");
      const hueco = await huecoOfrecido(tx, { barberoId: d.barberoId, servicioId: d.servicioId, horarioId: d.horarioId, inicio });
      if (!hueco) {
        if (await hayCruce(tx, d.barberoId, inicio, oferta.duracion)) throw new ErrorApp("hora_ocupada", 409, "Esa hora ya está ocupada.");
        throw new ErrorApp("hora_invalida", 422, "Esa hora no está en la cuadrícula del turno.");
      }
      let clienteId = d.clienteId ?? null;
      let tieneWhatsapp = false;
      if (clienteId) {
        const [cl] = await tx<{ whatsapp: string | null }[]>`SELECT whatsapp FROM barberia.clientes WHERE id = ${clienteId}::bigint`;
        if (!cl) throw new ErrorApp("no_encontrado", 404, "Cliente no encontrado.");
        tieneWhatsapp = !!cl.whatsapp;
      } else {
        const telefono = d.telefono ? normalizarTelefono(d.telefono) : null;
        if (d.telefono && !telefono) throw new ErrorApp("datos_invalidos", 422, "Teléfono inválido.");
        const [nuevo] = await tx<{ id: string }[]>`
          INSERT INTO barberia.clientes (nombre, whatsapp, origen, telefono_contacto)
          VALUES (${d.nombre!}, NULL, 'local', ${telefono}) RETURNING id::text`;
        clienteId = nuevo!.id;
      }
      const [cita] = await tx<{ id: string }[]>`
        INSERT INTO barberia.citas (cliente_id, barbero_id, servicio_id, horario_id, inicio, origen)
        VALUES (${clienteId}::bigint, ${d.barberoId}::bigint, ${d.servicioId}::bigint, ${d.horarioId}::bigint, ${inicio}::timestamptz, 'local')
        RETURNING id::text`;
      if (tieneWhatsapp) {
        await tx`INSERT INTO barberia.mensajes_whatsapp (cita_id, tipo, version_cita) VALUES (${cita!.id}::bigint, 'solicitud', 1)`;
      }
      await auditar({ actor: "personal", actorId: actor.perfilId, accion: "crear_local", entidad: "cita", entidadId: cita!.id }, tx);
      return cita!.id;
    });
  } catch (e) {
    throw aErrorApp(e);
  }
}

// ─── Catálogo ───────────────────────────────────────────────────────────────
const zonasValidas = new Set(Intl.supportedValuesOf("timeZone"));

export const esquemaSede = z.object({
  id: idTexto.optional(),
  nombre: z.string().trim().min(2).max(80),
  direccion: z.string().trim().min(5).max(200),
  zona: z.string().refine((z) => zonasValidas.has(z), "Zona horaria inválida"),
  telefono: z.string().trim().max(20).optional(),
  mapaUrl: z.union([z.url({ protocol: /^https$/ }), z.literal("")]).optional(),
  activa: z.boolean(),
});

export async function guardarSede(actor: Actor, entrada: z.infer<typeof esquemaSede>) {
  exigirAdmin(actor);
  const d = esquemaSede.parse(entrada);
  const telefono = d.telefono ? normalizarTelefono(d.telefono) : null;
  if (d.telefono && !telefono) throw new ErrorApp("datos_invalidos", 422, "Teléfono inválido.");
  const sql = db();
  if (d.id) {
    await sql`
      UPDATE barberia.sedes SET nombre = ${d.nombre}, direccion = ${d.direccion}, zona_horaria = ${d.zona},
        telefono_contacto = ${telefono}, mapa_url = ${d.mapaUrl || null}, activa = ${d.activa}
      WHERE id = ${d.id}::bigint`;
  } else {
    await sql`
      INSERT INTO barberia.sedes (nombre, direccion, zona_horaria, telefono_contacto, mapa_url, activa)
      VALUES (${d.nombre}, ${d.direccion}, ${d.zona}, ${telefono}, ${d.mapaUrl || null}, ${d.activa})`;
  }
  await auditar({ actor: "personal", actorId: actor.perfilId, accion: "guardar", entidad: "sede", entidadId: d.id ?? null });
}

export const esquemaBarbero = z.object({
  id: idTexto.optional(),
  sedeId: idTexto,
  nombre: z.string().trim().min(2).max(60),
  especialidad: z.string().trim().max(80).optional(),
  activo: z.boolean(),
});

export async function guardarBarbero(actor: Actor, entrada: z.infer<typeof esquemaBarbero>, fotoUrl?: string | null) {
  exigirAdmin(actor);
  const d = esquemaBarbero.parse(entrada);
  const sql = db();
  let id = d.id;
  if (id) {
    await sql`
      UPDATE barberia.barberos SET sede_id = ${d.sedeId}::bigint, nombre = ${d.nombre},
        especialidad = ${d.especialidad || null}, activo = ${d.activo}
        ${fotoUrl !== undefined ? sql`, foto_url = ${fotoUrl}` : sql``}
      WHERE id = ${id}::bigint`;
  } else {
    const [n] = await sql<{ id: string }[]>`
      INSERT INTO barberia.barberos (sede_id, nombre, especialidad, activo, foto_url)
      VALUES (${d.sedeId}::bigint, ${d.nombre}, ${d.especialidad || null}, ${d.activo}, ${fotoUrl ?? null})
      RETURNING id::text`;
    id = n!.id;
  }
  await auditar({ actor: "personal", actorId: actor.perfilId, accion: "guardar", entidad: "barbero", entidadId: id });
  return id;
}

export const esquemaServicio = z.object({
  id: idTexto.optional(),
  nombre: z.string().trim().min(2).max(60),
  descripcion: z.string().trim().max(200).optional(),
  activo: z.boolean(),
});

export async function guardarServicio(actor: Actor, entrada: z.infer<typeof esquemaServicio>, imagenUrl?: string | null) {
  exigirAdmin(actor);
  const d = esquemaServicio.parse(entrada);
  const sql = db();
  try {
    if (d.id) {
      await sql`
        UPDATE barberia.servicios SET nombre = ${d.nombre}, descripcion = ${d.descripcion || null}, activo = ${d.activo}
          ${imagenUrl !== undefined ? sql`, imagen_url = ${imagenUrl}` : sql``}
        WHERE id = ${d.id}::bigint`;
    } else {
      await sql`
        INSERT INTO barberia.servicios (nombre, descripcion, activo, imagen_url)
        VALUES (${d.nombre}, ${d.descripcion || null}, ${d.activo}, ${imagenUrl ?? null})`;
    }
  } catch (e) {
    const err = aErrorApp(e);
    if (err.codigo === "conflicto") throw new ErrorApp("conflicto", 409, "Ya existe un servicio con ese nombre.");
    throw err;
  }
  await auditar({ actor: "personal", actorId: actor.perfilId, accion: "guardar", entidad: "servicio", entidadId: d.id ?? null });
}

export const esquemaOferta = z.object({
  barberoId: idTexto,
  servicioId: idTexto,
  precio: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, "Precio inválido"),
  duracion: z.coerce.number().int().min(5).max(480),
  activo: z.boolean(),
});

/** Cambiar precio o duración no altera precio_acordado de citas existentes. */
export async function guardarOferta(actor: Actor, entrada: z.infer<typeof esquemaOferta>) {
  exigirAdmin(actor);
  const d = esquemaOferta.parse(entrada);
  await db()`
    INSERT INTO barberia.barbero_servicio (barbero_id, servicio_id, precio, duracion_min, activo)
    VALUES (${d.barberoId}::bigint, ${d.servicioId}::bigint, ${d.precio}::numeric, ${d.duracion}, ${d.activo})
    ON CONFLICT (barbero_id, servicio_id) DO UPDATE
      SET precio = EXCLUDED.precio, duracion_min = EXCLUDED.duracion_min, activo = EXCLUDED.activo`;
  await auditar({
    actor: "personal",
    actorId: actor.perfilId,
    accion: "guardar_oferta",
    entidad: "barbero_servicio",
    entidadId: `${d.barberoId}:${d.servicioId}`,
    detalle: { precio: d.precio, duracion: d.duracion, activo: d.activo },
  });
}

export async function listarCatalogoAdmin() {
  const sql = db();
  const barberos = await sql<
    { id: string; sedeId: string; nombre: string; especialidad: string | null; fotoUrl: string | null; activo: boolean; citas: number }[]
  >`
    SELECT b.id::text, b.sede_id::text AS "sedeId", b.nombre, b.especialidad, b.foto_url AS "fotoUrl", b.activo,
           (SELECT count(*)::int FROM barberia.citas c WHERE c.barbero_id = b.id) AS citas
    FROM barberia.barberos b ORDER BY b.id`;
  const servicios = await sql<{ id: string; nombre: string; descripcion: string | null; imagenUrl: string | null; activo: boolean }[]>`
    SELECT id::text, nombre, descripcion, imagen_url AS "imagenUrl", activo FROM barberia.servicios ORDER BY id`;
  const ofertas = await sql<{ barberoId: string; servicioId: string; precio: string; duracion: number; activo: boolean }[]>`
    SELECT barbero_id::text AS "barberoId", servicio_id::text AS "servicioId", precio::text AS precio,
           duracion_min AS duracion, activo FROM barberia.barbero_servicio ORDER BY barbero_id, servicio_id`;
  const sedes = await sql<
    { id: string; nombre: string; direccion: string; zona: string; telefono: string | null; mapaUrl: string | null; activa: boolean }[]
  >`
    SELECT id::text, nombre, direccion, zona_horaria AS zona, telefono_contacto AS telefono, mapa_url AS "mapaUrl", activa
    FROM barberia.sedes ORDER BY id`;
  return { barberos, servicios, ofertas, sedes };
}

// ─── Turnos ─────────────────────────────────────────────────────────────────
export const esquemaTurnos = z.object({
  barberoId: idTexto,
  desde: fecha,
  hasta: fecha,
  dias: z.array(z.number().int().min(1).max(7)).min(1),
  tramos: z
    .array(z.object({ desde: z.string().regex(/^\d{2}:\d{2}$/), hasta: z.string().regex(/^\d{2}:\d{2}$/) }))
    .min(1)
    .max(4),
});

export interface PropuestaTurno {
  inicio: Date;
  fin: Date;
  conflicto: boolean;
}

/** Vista previa (aplicar=false) o generación de turnos por rango. Los tramos separados marcan el descanso. */
export async function generarTurnos(actor: Actor, entrada: z.infer<typeof esquemaTurnos>, aplicar: boolean) {
  exigirAdmin(actor);
  const d = esquemaTurnos.parse(entrada);
  for (const t of d.tramos) if (t.desde >= t.hasta) throw new ErrorApp("datos_invalidos", 422, `Tramo inválido ${t.desde}–${t.hasta}`);
  if (d.hasta < d.desde) throw new ErrorApp("datos_invalidos", 422, "La fecha final es anterior a la inicial.");
  const sql = db();
  const [filaDias] = await sql<{ dias: number }[]>`SELECT (${d.hasta}::date - ${d.desde}::date) AS dias`;
  const dias = filaDias?.dias ?? 0;
  if (dias > 92) throw new ErrorApp("datos_invalidos", 422, "Genera como máximo 3 meses por vez.");
  const desdes = d.tramos.map((t) => t.desde);
  const hastas = d.tramos.map((t) => t.hasta);
  const propuestas = await sql<PropuestaTurno[]>`
    WITH b AS (
      SELECT b.id, s.zona_horaria AS zona FROM barberia.barberos b JOIN barberia.sedes s ON s.id = b.sede_id
      WHERE b.id = ${d.barberoId}::bigint
    ), cand AS (
      SELECT (g::date + t.desde::time) AT TIME ZONE b.zona AS inicio, (g::date + t.hasta::time) AT TIME ZONE b.zona AS fin
      FROM b, generate_series(${d.desde}::date, ${d.hasta}::date, interval '1 day') g,
           unnest(${desdes}::text[], ${hastas}::text[]) AS t(desde, hasta)
      WHERE extract(isodow FROM g)::int = ANY(${d.dias}::int[])
    )
    SELECT cand.inicio, cand.fin,
      EXISTS (SELECT 1 FROM barberia.horarios h WHERE h.barbero_id = ${d.barberoId}::bigint
              AND tstzrange(h.inicio, h.fin, '[)') && tstzrange(cand.inicio, cand.fin, '[)')) AS conflicto
    FROM cand ORDER BY cand.inicio`;
  if (!aplicar) return { propuestas, creados: 0 };
  let creados = 0;
  await sql.begin(async (tx) => {
    for (const p of propuestas) {
      if (p.conflicto) continue;
      await tx`INSERT INTO barberia.horarios (barbero_id, inicio, fin) VALUES (${d.barberoId}::bigint, ${p.inicio}, ${p.fin})`;
      creados++;
    }
    await auditar(
      { actor: "personal", actorId: actor.perfilId, accion: "generar_turnos", entidad: "barbero", entidadId: d.barberoId, detalle: { creados } },
      tx,
    );
  });
  return { propuestas, creados };
}

export async function listarTurnos(actor: Actor, barberoId: string | null, desde: string) {
  const barbero = filtroBarbero(actor, barberoId);
  return db()<{ id: string; barberoId: string; barbero: string; inicio: Date; fin: Date; zona: string; citas: number }[]>`
    SELECT h.id::text, b.id::text AS "barberoId", b.nombre AS barbero, h.inicio, h.fin, s.zona_horaria AS zona,
           (SELECT count(*)::int FROM barberia.citas c WHERE c.horario_id = h.id AND c.estado <> 'cancelada') AS citas
    FROM barberia.horarios h JOIN barberia.barberos b ON b.id = h.barbero_id JOIN barberia.sedes s ON s.id = b.sede_id
    WHERE (h.inicio AT TIME ZONE s.zona_horaria)::date BETWEEN ${desde}::date AND ${desde}::date + 13
      AND (${barbero}::bigint IS NULL OR b.id = ${barbero}::bigint)
    ORDER BY h.inicio, b.id`;
}

export async function eliminarTurno(actor: Actor, horarioId: string) {
  exigirAdmin(actor);
  try {
    const r = await db()`DELETE FROM barberia.horarios WHERE id = ${horarioId}::bigint`;
    if (r.count === 0) throw new ErrorApp("no_encontrado", 404, "El turno no existe.");
  } catch (e) {
    const err = aErrorApp(e);
    if (err.codigo === "oferta_inactiva") {
      throw new ErrorApp("conflicto", 409, "El turno tiene citas (también canceladas) y se conserva como historial.");
    }
    throw err;
  }
  await auditar({ actor: "personal", actorId: actor.perfilId, accion: "eliminar_turno", entidad: "horario", entidadId: horarioId });
}

// ─── Clientes ───────────────────────────────────────────────────────────────
export async function buscarClientes(actor: Actor, q: string) {
  const texto = q.trim().slice(0, 60);
  const digitos = texto.replace(/\D/g, "");
  const barbero = filtroBarbero(actor, null);
  return db()<{ id: string; nombre: string; whatsapp: string | null; origen: string; citas: number; ultima: Date | null }[]>`
    SELECT cl.id::text, cl.nombre, cl.whatsapp, cl.origen,
           count(c.id)::int AS citas, max(c.inicio) AS ultima
    FROM barberia.clientes cl
    LEFT JOIN barberia.citas c ON c.cliente_id = cl.id AND (${barbero}::bigint IS NULL OR c.barbero_id = ${barbero}::bigint)
    WHERE (${texto} = '' OR lower(cl.nombre) LIKE '%' || lower(${texto}) || '%'
           OR (${digitos} <> '' AND length(${digitos}) >= 4 AND (cl.whatsapp LIKE '%' || ${digitos} || '%' OR cl.telefono_contacto LIKE '%' || ${digitos} || '%')))
    GROUP BY cl.id
    HAVING ${barbero}::bigint IS NULL OR count(c.id) > 0
    ORDER BY max(c.inicio) DESC NULLS LAST, cl.id DESC
    LIMIT 50`;
}

export async function historialCliente(actor: Actor, clienteId: string) {
  const barbero = filtroBarbero(actor, null);
  const sql = db();
  const [cliente] = await sql<{ id: string; nombre: string; whatsapp: string | null; telefono: string | null; origen: string; creado: Date }[]>`
    SELECT id::text, nombre, whatsapp, telefono_contacto AS telefono, origen, creado_en AS creado
    FROM barberia.clientes WHERE id = ${clienteId}::bigint`;
  if (!cliente) return null;
  const citas = await sql<{ id: string; inicio: Date; fin: Date; estado: string; precio: string; barbero: string; servicio: string; zona: string }[]>`
    SELECT c.id::text, c.inicio, c.fin, c.estado, c.precio_acordado::text AS precio, b.nombre AS barbero, sv.nombre AS servicio, s.zona_horaria AS zona
    FROM barberia.citas c JOIN barberia.barberos b ON b.id = c.barbero_id JOIN barberia.sedes s ON s.id = b.sede_id
    JOIN barberia.servicios sv ON sv.id = c.servicio_id
    WHERE c.cliente_id = ${clienteId}::bigint AND (${barbero}::bigint IS NULL OR c.barbero_id = ${barbero}::bigint)
    ORDER BY c.inicio DESC LIMIT 100`;
  if (barbero && citas.length === 0) return null; // un barbero no ve clientes ajenos
  return { cliente, citas };
}

// ─── Mensajes ───────────────────────────────────────────────────────────────
export interface FilaMensaje {
  tabla: "mensajes_whatsapp" | "mensajes_salida";
  id: string;
  tipo: string;
  estado: string;
  intentos: number;
  incierto: boolean;
  error: string | null;
  creado: Date;
  enviado: Date | null;
  citaId: string | null;
  destino: string | null;
}

/** Lista estados de entrega sin contenido ni enlaces activos. */
export async function listarMensajes(actor: Actor, filtro: "todos" | "problemas") {
  exigirAdmin(actor);
  const soloProblemas = filtro === "problemas";
  return db()<FilaMensaje[]>`
    SELECT * FROM (
      SELECT 'mensajes_whatsapp' AS tabla, m.id::text, m.tipo, m.estado, m.intentos, m.incierto, m.ultimo_error AS error,
             m.creado_en AS creado, m.enviado_en AS enviado, m.cita_id::text AS "citaId", cl.whatsapp AS destino
      FROM barberia.mensajes_whatsapp m JOIN barberia.citas c ON c.id = m.cita_id JOIN barberia.clientes cl ON cl.id = c.cliente_id
      WHERE m.tipo <> 'respuesta'
      UNION ALL
      SELECT 'mensajes_salida', id::text, tipo, estado, intentos, incierto, ultimo_error, creado_en, enviado_en, NULL, destino
      FROM barberia.mensajes_salida
    ) x
    WHERE NOT ${soloProblemas} OR x.estado = 'fallido' OR x.incierto OR (x.estado = 'pendiente' AND x.intentos > 0)
    ORDER BY x.creado DESC LIMIT 150`;
}

const tablaMensaje = z.enum(["mensajes_whatsapp", "mensajes_salida"]);

/** Reintenta un envío fallido o pendiente. Un resultado incierto exige conciliar primero. */
export async function reintentarMensaje(actor: Actor, tabla: string, id: string) {
  exigirAdmin(actor);
  const t = tablaMensaje.parse(tabla);
  idTexto.parse(id);
  const r = await db().unsafe(
    `UPDATE barberia.${t} SET estado = 'pendiente', proximo_intento = now(), bloqueado_hasta = NULL,
       intentos = LEAST(intentos, 4), actualizado_en = now()
     WHERE id = $1 AND estado IN ('fallido','pendiente') AND NOT incierto`,
    [id],
  );
  if (r.count === 0) throw new ErrorApp("conflicto", 409, "Ese mensaje no se puede reintentar (revisa si es incierto).");
  await auditar({ actor: "personal", actorId: actor.perfilId, accion: "reintentar", entidad: t, entidadId: id });
}

/** Conciliación manual de un envío incierto: el personal verificó en Meta si salió o no. */
export async function conciliarMensaje(actor: Actor, tabla: string, id: string, resultado: "salio" | "no_salio") {
  exigirAdmin(actor);
  const t = tablaMensaje.parse(tabla);
  idTexto.parse(id);
  const sql =
    resultado === "salio"
      ? `UPDATE barberia.${t} SET estado = 'enviado', incierto = false, ultimo_error = 'Conciliado: enviado', actualizado_en = now() WHERE id = $1 AND incierto`
      : `UPDATE barberia.${t} SET estado = 'pendiente', incierto = false, proximo_intento = now(), ultimo_error = 'Conciliado: reenviar', actualizado_en = now() WHERE id = $1 AND incierto`;
  const r = await db().unsafe(sql, [id]);
  if (r.count === 0) throw new ErrorApp("conflicto", 409, "Ese mensaje no está pendiente de conciliación.");
  await auditar({ actor: "personal", actorId: actor.perfilId, accion: `conciliar_${resultado}`, entidad: t, entidadId: id });
}

export async function solicitudesAyuda(actor: Actor) {
  exigirAdmin(actor);
  return db()<{ whatsapp: string; nombre: string | null; desde: Date }[]>`
    SELECT cv.whatsapp, cl.nombre, cv.ayuda_solicitada_en AS desde
    FROM barberia.conversaciones cv LEFT JOIN barberia.clientes cl ON cl.whatsapp = cv.whatsapp
    WHERE cv.ayuda_solicitada_en IS NOT NULL AND cv.ayuda_atendida_en IS NULL
    ORDER BY cv.ayuda_solicitada_en`;
}

export async function atenderAyuda(actor: Actor, whatsapp: string) {
  exigirAdmin(actor);
  await db()`UPDATE barberia.conversaciones SET ayuda_atendida_en = now() WHERE whatsapp = ${whatsapp}`;
}
