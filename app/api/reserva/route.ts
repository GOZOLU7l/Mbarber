import { exigirSesion } from "@/lib/server/sesion";
import { crearReserva, esquemaReserva } from "@/lib/server/reservas";
import { aResumen, obtenerCita } from "@/lib/server/citas";
import { json, leerJson, respuestaError, verificarOrigen } from "@/lib/server/http";
import { limitar } from "@/lib/server/limites";
import { ErrorApp } from "@/lib/server/errores";
import { enviarMensajesDeCita } from "@/lib/whatsapp/cola";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    verificarOrigen(req);
    const sesion = await exigirSesion();
    await limitar(`reserva:${sesion.id}`, 20, 600);
    const datos = esquemaReserva.parse(await leerJson(req));
    let resultado;
    try {
      resultado = await crearReserva(sesion, datos);
    } catch (e) {
      if (e instanceof ErrorApp && e.codigo === "ya_reservado" && typeof e.extra.citaId === "string") {
        const previa = await obtenerCita(e.extra.citaId);
        if (previa) e.extra = { cita: aResumen(previa) };
      }
      throw e;
    }
    const cita = await obtenerCita(resultado.citaId);
    // La reserva ya está guardada. Un fallo de mensajería no la deshace.
    const mensajeria = await enviarMensajesDeCita(resultado.citaId).catch(() => "pendiente" as const);
    return json({ cita: cita ? aResumen(cita) : null, mensajeria, repetida: resultado.repetida }, resultado.repetida ? 200 : 201);
  } catch (e) {
    return respuestaError(e);
  }
}
