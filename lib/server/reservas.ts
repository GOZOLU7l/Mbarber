import "server-only";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { ErrorApp, aErrorApp } from "@/lib/server/errores";
import { sha256Hex } from "@/lib/server/cripto";
import { aCentimos } from "@/lib/formato";
import { hayCruce, huecoOfrecido, huecosDelDia } from "@/lib/server/disponibilidad";
import { auditar } from "@/lib/server/auditoria";
import { fechaEnZona } from "@/lib/formato";
import type { SesionReserva } from "@/lib/server/sesion";
import type { Hueco } from "@/lib/tipos";

const id = z.string().regex(/^\d{1,18}$/);

export const esquemaReserva = z.object({
  clave: z.uuid(),
  sedeId: id,
  barberoId: id,
  servicioId: id,
  horarioId: id,
  inicio: z.iso.datetime({ offset: true }),
  precioEsperado: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/),
  duracionEsperada: z.number().int().min(1).max(1440),
  cualquiera: z.boolean().default(false),
});
export type DatosReserva = z.infer<typeof esquemaReserva>;

function huella(d: DatosReserva): string {
  const { clave: _clave, ...resto } = d;
  void _clave;
  const normal = { ...resto, inicio: new Date(d.inicio).toISOString(), precioEsperado: String(aCentimos(d.precioEsperado)) };
  return sha256Hex(JSON.stringify(normal, Object.keys(normal).sort()));
}

export interface ResultadoReserva {
  citaId: string;
  repetida: boolean;
}

/**
 * Guarda la reserva en UNA transacción:
 *  - bloquea la sesión (dos pulsaciones simultáneas se serializan),
 *  - idempotencia por (sesión, clave): un reintento devuelve la misma cita,
 *  - valida oferta activa, sede, precio y duración presentados, fecha futura y cuadrícula,
 *  - llama a barberia.reservar (consume el enlace y encola la solicitud de WhatsApp).
 * Cualquier fallo revierte todo, incluido el consumo del enlace.
 */
export async function crearReserva(sesion: SesionReserva, datos: DatosReserva): Promise<ResultadoReserva> {
  const firma = huella(datos);
  const inicio = new Date(datos.inicio);
  try {
    return await db().begin(async (tx) => {
      const [s] = await tx<{ citaId: string | null }[]>`
        SELECT cita_id::text AS "citaId" FROM barberia.sesiones_reserva WHERE id = ${sesion.id} FOR UPDATE`;
      if (!s) throw new ErrorApp("sesion_vencida", 401, "Tu sesión venció.");

      const [previa] = await tx<{ huella: string; citaId: string }[]>`
        SELECT huella, cita_id::text AS "citaId" FROM barberia.solicitudes_reserva
        WHERE sesion_id = ${sesion.id} AND clave = ${datos.clave}::uuid`;
      if (previa) {
        if (previa.huella !== firma) {
          throw new ErrorApp("clave_reutilizada", 422, "Esta solicitud ya se usó con otros datos.");
        }
        return { citaId: previa.citaId, repetida: true };
      }
      if (s.citaId) {
        throw new ErrorApp("ya_reservado", 409, "Ya agendaste una cita con este enlace.", { citaId: s.citaId });
      }
      if (sesion.alcance !== "reserva") throw new ErrorApp("prohibido", 403, "Este enlace no permite reservar.");

      const [enlace] = await tx<{ usado: Date | null; vence: Date; hash: string }[]>`
        SELECT usado_en AS usado, vence_en AS vence, token_hash AS hash
        FROM barberia.enlaces_reserva WHERE id = ${sesion.enlaceId} FOR UPDATE`;
      if (!enlace || enlace.vence <= new Date()) {
        throw new ErrorApp("sesion_vencida", 410, "Tu enlace venció. Pide uno nuevo por WhatsApp.");
      }
      if (enlace.usado) {
        const [otra] = await tx<{ citaId: string }[]>`
          SELECT cita_id::text AS "citaId" FROM barberia.sesiones_reserva
          WHERE enlace_id = ${sesion.enlaceId} AND cita_id IS NOT NULL LIMIT 1`;
        if (otra) throw new ErrorApp("ya_reservado", 409, "Ya agendaste una cita con este enlace.", { citaId: otra.citaId });
        throw new ErrorApp("enlace_invalido", 410, "El enlace ya se utilizó.");
      }

      const [oferta] = await tx<{ precio: string; duracion: number; sedeId: string; activa: boolean }[]>`
        SELECT bs.precio::text AS precio, bs.duracion_min AS duracion, b.sede_id::text AS "sedeId",
               (bs.activo AND b.activo AND s.activa AND sv.activo) AS activa
        FROM barberia.barbero_servicio bs
        JOIN barberia.barberos b ON b.id = bs.barbero_id
        JOIN barberia.sedes s ON s.id = b.sede_id
        JOIN barberia.servicios sv ON sv.id = bs.servicio_id
        WHERE bs.barbero_id = ${datos.barberoId} AND bs.servicio_id = ${datos.servicioId}`;
      if (!oferta || !oferta.activa) {
        throw new ErrorApp("oferta_inactiva", 409, "Ese servicio ya no está disponible con este barbero.");
      }
      if (oferta.sedeId !== datos.sedeId) throw new ErrorApp("datos_invalidos", 422, "El barbero no pertenece a esa sede.");
      if (aCentimos(oferta.precio) !== aCentimos(datos.precioEsperado) || oferta.duracion !== datos.duracionEsperada) {
        throw new ErrorApp("tarifa_cambiada", 409, "La tarifa cambió. Revisa el nuevo importe.", {
          precio: oferta.precio,
          duracion: oferta.duracion,
        });
      }
      if (inicio <= new Date()) throw new ErrorApp("hora_invalida", 422, "Esa hora ya pasó. Elige otra.");

      const hueco = await huecoOfrecido(tx, {
        barberoId: datos.barberoId,
        servicioId: datos.servicioId,
        horarioId: datos.horarioId,
        inicio,
      });
      if (!hueco) {
        if (await hayCruce(tx, datos.barberoId, inicio, oferta.duracion)) {
          throw new ErrorApp("hora_ocupada", 409, "Esa hora acaba de ocuparse. Elige otra.");
        }
        throw new ErrorApp("hora_invalida", 422, "Esa hora no está disponible para este servicio.");
      }

      const [nueva] = await tx<{ id: string }[]>`
        SELECT barberia.reservar(${enlace.hash}, ${datos.barberoId}::bigint, ${datos.servicioId}::bigint,
                                 ${datos.horarioId}::bigint, ${inicio}::timestamptz)::text AS id`;
      const citaId = nueva!.id;
      await tx`UPDATE barberia.mensajes_whatsapp SET version_cita = 1 WHERE cita_id = ${citaId} AND tipo = 'solicitud'`;
      await tx`UPDATE barberia.sesiones_reserva SET cita_id = ${citaId} WHERE id = ${sesion.id}`;
      await tx`
        INSERT INTO barberia.solicitudes_reserva (sesion_id, clave, huella, cita_id)
        VALUES (${sesion.id}, ${datos.clave}::uuid, ${firma}, ${citaId})`;
      await auditar(
        { actor: "cliente", actorId: sesion.clienteId, accion: "reservar", entidad: "cita", entidadId: citaId, detalle: { cualquiera: datos.cualquiera } },
        tx,
      );
      return { citaId, repetida: false };
    });
  } catch (e) {
    const err = aErrorApp(e);
    if (err.codigo === "hora_ocupada" && datos.cualquiera) {
      // Con «Cualquier barbero», ofrecer otro profesional libre a la misma hora (requiere aceptación).
      const alternativa = await alternativaMismaHora(datos).catch(() => null);
      if (alternativa) err.extra = { ...err.extra, alternativa };
    }
    throw err;
  }
}

async function alternativaMismaHora(d: DatosReserva): Promise<Hueco | null> {
  const [sede] = await db()<{ zona: string }[]>`SELECT zona_horaria AS zona FROM barberia.sedes WHERE id = ${d.sedeId}`;
  if (!sede) return null;
  const fecha = fechaEnZona(d.inicio, sede.zona);
  const huecos = await huecosDelDia({ sedeId: d.sedeId, servicioId: d.servicioId, barberoId: null }, fecha);
  const objetivo = new Date(d.inicio).getTime();
  return huecos.find((h) => h.libre && new Date(h.inicio).getTime() === objetivo && h.barberoId !== d.barberoId) ?? null;
}
