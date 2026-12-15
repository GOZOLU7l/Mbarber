import "server-only";
import { db, type Tx } from "@/lib/server/db";
import { ErrorApp, aErrorApp } from "@/lib/server/errores";
import { aCentimos } from "@/lib/formato";
import { hayCruce, huecoOfrecido } from "@/lib/server/disponibilidad";
import { auditar } from "@/lib/server/auditoria";

export interface Autor {
  actor: "cliente" | "personal";
  actorId: string;
}

interface CitaBloqueada {
  id: string;
  estado: string;
  version: number;
  inicio: Date;
  barberoId: string;
  servicioId: string;
  clienteId: string;
  whatsapp: string | null;
}

async function bloquearCita(tx: Tx, citaId: string): Promise<CitaBloqueada> {
  const [c] = await tx<CitaBloqueada[]>`
    SELECT c.id::text, c.estado, c.version, c.inicio, c.barbero_id::text AS "barberoId",
           c.servicio_id::text AS "servicioId", c.cliente_id::text AS "clienteId", cl.whatsapp
    FROM barberia.citas c JOIN barberia.clientes cl ON cl.id = c.cliente_id
    WHERE c.id = ${citaId}::bigint FOR UPDATE OF c`;
  if (!c) throw new ErrorApp("no_encontrado", 404, "La cita no existe.");
  return c;
}

/** Cancela y libera el intervalo. Avisa por WhatsApp si el cliente tiene número verificado. */
export async function cancelarCita(
  citaId: string,
  autor: Autor,
  opciones: { versionEsperada?: number; enlaceId?: string } = {},
): Promise<void> {
  try {
    await db().begin(async (tx) => {
      const c = await bloquearCita(tx, citaId);
      if (opciones.versionEsperada !== undefined && c.version !== opciones.versionEsperada) {
        throw new ErrorApp("conflicto", 409, "La cita cambió mientras la revisabas. Vuelve a cargarla.");
      }
      if (!["agendada", "confirmada"].includes(c.estado)) {
        throw new ErrorApp("estado_invalido", 409, "Esta cita ya no se puede cancelar.");
      }
      if (autor.actor === "cliente" && c.inicio <= new Date()) {
        throw new ErrorApp("estado_invalido", 409, "La hora de la cita ya pasó.");
      }
      await tx`UPDATE barberia.citas SET estado = 'cancelada' WHERE id = ${citaId}::bigint`;
      if (opciones.enlaceId) await consumirEnlaceGestion(tx, opciones.enlaceId, citaId);
      if (c.whatsapp) {
        await tx`INSERT INTO barberia.mensajes_whatsapp (cita_id, tipo, version_cita) VALUES (${citaId}::bigint, 'cancelacion', ${c.version})`;
      }
      await auditar({ actor: autor.actor, actorId: autor.actorId, accion: "cancelar", entidad: "cita", entidadId: citaId }, tx);
    });
  } catch (e) {
    throw aErrorApp(e);
  }
}

/**
 * Mueve la cita a otro turno/hora del mismo barbero y servicio, en una transacción.
 * Si hay cruce o falla algo, se conserva la cita original. Sube la versión (invalida
 * botones «Confirmado» anteriores) y vuelve a pedir confirmación por WhatsApp.
 * Si la tarifa vigente difiere de la mostrada, se rechaza para pedir aceptación.
 */
export async function reprogramarCita(
  citaId: string,
  nuevo: { horarioId: string; inicio: Date; precioEsperado: string; versionEsperada: number },
  autor: Autor,
  opciones: { enlaceId?: string } = {},
): Promise<{ version: number }> {
  try {
    return await db().begin(async (tx) => {
      const c = await bloquearCita(tx, citaId);
      if (c.version !== nuevo.versionEsperada) {
        throw new ErrorApp("conflicto", 409, "La cita cambió mientras la revisabas. Vuelve a cargarla.");
      }
      if (!["agendada", "confirmada"].includes(c.estado)) {
        throw new ErrorApp("estado_invalido", 409, "Esta cita ya no se puede mover.");
      }
      if (nuevo.inicio <= new Date()) throw new ErrorApp("hora_invalida", 422, "Elige una hora futura.");
      const [oferta] = await tx<{ precio: string; duracion: number; activa: boolean }[]>`
        SELECT bs.precio::text AS precio, bs.duracion_min AS duracion, (bs.activo AND b.activo) AS activa
        FROM barberia.barbero_servicio bs JOIN barberia.barberos b ON b.id = bs.barbero_id
        WHERE bs.barbero_id = ${c.barberoId}::bigint AND bs.servicio_id = ${c.servicioId}::bigint`;
      if (!oferta?.activa) throw new ErrorApp("oferta_inactiva", 409, "El servicio ya no está disponible con este barbero.");
      if (aCentimos(oferta.precio) !== aCentimos(nuevo.precioEsperado)) {
        throw new ErrorApp("tarifa_cambiada", 409, "La tarifa vigente es distinta. Acepta el nuevo importe para continuar.", {
          precio: oferta.precio,
          duracion: oferta.duracion,
        });
      }
      const hueco = await huecoOfrecido(tx, {
        barberoId: c.barberoId,
        servicioId: c.servicioId,
        horarioId: nuevo.horarioId,
        inicio: nuevo.inicio,
      });
      if (!hueco) {
        if (await hayCruce(tx, c.barberoId, nuevo.inicio, oferta.duracion, citaId)) {
          throw new ErrorApp("hora_ocupada", 409, "Esa hora ya está ocupada. Se conservó tu cita original.");
        }
        throw new ErrorApp("hora_invalida", 422, "Esa hora no está disponible para este servicio.");
      }
      const [r] = await tx<{ version: number }[]>`
        UPDATE barberia.citas
        SET horario_id = ${nuevo.horarioId}::bigint, inicio = ${nuevo.inicio}::timestamptz,
            estado = 'agendada', version = version + 1
        WHERE id = ${citaId}::bigint RETURNING version`;
      if (opciones.enlaceId) await consumirEnlaceGestion(tx, opciones.enlaceId, citaId);
      if (c.whatsapp) {
        await tx`INSERT INTO barberia.mensajes_whatsapp (cita_id, tipo, version_cita) VALUES (${citaId}::bigint, 'cambio', ${r!.version})`;
      }
      await auditar(
        { actor: autor.actor, actorId: autor.actorId, accion: "reprogramar", entidad: "cita", entidadId: citaId, detalle: { version: r!.version } },
        tx,
      );
      return { version: r!.version };
    });
  } catch (e) {
    throw aErrorApp(e);
  }
}

async function consumirEnlaceGestion(tx: Tx, enlaceId: string, citaId: string) {
  const r = await tx`
    UPDATE barberia.enlaces_reserva SET usado_en = now()
    WHERE id = ${enlaceId}::bigint AND alcance = 'gestion' AND cita_id = ${citaId}::bigint
      AND usado_en IS NULL AND vence_en > now()`;
  if (r.count !== 1) throw new ErrorApp("enlace_invalido", 410, "El enlace venció o ya se utilizó.");
}

/** Registro de asistencia por el personal: atendida / no_asistio (después de la hora). */
export async function registrarEstado(citaId: string, estado: "atendida" | "no_asistio", autor: Autor): Promise<void> {
  try {
    await db().begin(async (tx) => {
      await bloquearCita(tx, citaId);
      await tx`UPDATE barberia.citas SET estado = ${estado} WHERE id = ${citaId}::bigint`;
      await auditar({ actor: autor.actor, actorId: autor.actorId, accion: estado, entidad: "cita", entidadId: citaId }, tx);
    });
  } catch (e) {
    throw aErrorApp(e);
  }
}
