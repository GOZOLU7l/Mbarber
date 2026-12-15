import { z } from "zod";
import { exigirSesion, puedeGestionar } from "@/lib/server/sesion";
import { cancelarCita, reprogramarCita } from "@/lib/server/gestion";
import { aResumen, obtenerCita } from "@/lib/server/citas";
import { json, leerJson, respuestaError, verificarOrigen } from "@/lib/server/http";
import { limitar } from "@/lib/server/limites";
import { ErrorApp } from "@/lib/server/errores";
import { enviarMensajesDeCita } from "@/lib/whatsapp/cola";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const esquema = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("cancelar"), version: z.number().int().min(1) }),
  z.object({
    accion: z.literal("reprogramar"),
    version: z.number().int().min(1),
    horarioId: z.string().regex(/^\d{1,18}$/),
    inicio: z.iso.datetime({ offset: true }),
    precioEsperado: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/),
  }),
]);

/** Cancelar o mover UNA cita con un enlace temporal restringido a ella. */
export async function POST(req: Request) {
  try {
    verificarOrigen(req);
    const sesion = await exigirSesion();
    if (!puedeGestionar(sesion)) throw new ErrorApp("sesion_vencida", 410, "El enlace venció o ya se usó. Pide otro por WhatsApp.");
    await limitar(`gestion:${sesion.id}`, 20, 600);
    const d = esquema.parse(await leerJson(req));
    const citaId = sesion.citaId!;
    const cita = await obtenerCita(citaId);
    if (!cita || cita.clienteId !== sesion.clienteId) throw new ErrorApp("prohibido", 403, "Esta cita no es tuya.");
    const autor = { actor: "cliente" as const, actorId: sesion.clienteId };
    if (d.accion === "cancelar") {
      await cancelarCita(citaId, autor, { versionEsperada: d.version, enlaceId: sesion.enlaceId });
    } else {
      await reprogramarCita(
        citaId,
        { horarioId: d.horarioId, inicio: new Date(d.inicio), precioEsperado: d.precioEsperado, versionEsperada: d.version },
        autor,
        { enlaceId: sesion.enlaceId },
      );
    }
    const mensajeria = await enviarMensajesDeCita(citaId).catch(() => "pendiente" as const);
    const actual = await obtenerCita(citaId);
    return json({ cita: actual ? aResumen(actual) : null, mensajeria });
  } catch (e) {
    return respuestaError(e);
  }
}
