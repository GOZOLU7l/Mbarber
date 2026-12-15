import { db } from "@/lib/server/db";
import { exigirSesion } from "@/lib/server/sesion";
import { json, respuestaError, verificarOrigen } from "@/lib/server/http";
import { limitar } from "@/lib/server/limites";
import { ErrorApp } from "@/lib/server/errores";
import { enviarMensajesDeCita } from "@/lib/whatsapp/cola";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Reintenta SOLO el envío de WhatsApp de la cita de esta sesión. Nunca crea otra reserva. */
export async function POST(req: Request) {
  try {
    verificarOrigen(req);
    const sesion = await exigirSesion();
    if (!sesion.citaId) throw new ErrorApp("no_encontrado", 404, "No hay una cita en esta sesión.");
    await limitar(`reenviar:${sesion.id}`, 5, 600);
    await db()`
      UPDATE barberia.mensajes_whatsapp
      SET estado = 'pendiente', proximo_intento = now(), bloqueado_hasta = NULL, intentos = LEAST(intentos, 4)
      WHERE cita_id = ${sesion.citaId} AND tipo IN ('solicitud','cambio','cancelacion')
        AND estado IN ('fallido','pendiente') AND NOT incierto AND (ultimo_error IS NULL OR ultimo_error NOT LIKE 'Omitido:%')`;
    return json({ mensajeria: await enviarMensajesDeCita(sesion.citaId) });
  } catch (e) {
    return respuestaError(e);
  }
}
