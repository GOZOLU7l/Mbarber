import { z } from "zod";
import { exigirSesion } from "@/lib/server/sesion";
import { diasDisponibles, huecosDelDia } from "@/lib/server/disponibilidad";
import { obtenerCita } from "@/lib/server/citas";
import { json, respuestaError } from "@/lib/server/http";
import { limitar } from "@/lib/server/limites";
import { ErrorApp } from "@/lib/server/errores";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const id = z.string().regex(/^\d{1,18}$/);
const consulta = z.object({
  sede: id,
  servicio: id,
  barbero: z.union([id, z.literal("cualquiera")]),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET(req: Request) {
  try {
    const sesion = await exigirSesion();
    await limitar(`disp:${sesion.id}`, 400, 600);
    const p = consulta.parse(Object.fromEntries(new URL(req.url).searchParams));
    const filtro = { sedeId: p.sede, servicioId: p.servicio, barberoId: p.barbero === "cualquiera" ? null : p.barbero };
    if (sesion.alcance === "gestion") {
      // Un enlace de gestión solo consulta el barbero y servicio de su cita.
      const cita = sesion.citaId ? await obtenerCita(sesion.citaId) : null;
      if (!cita || cita.barbero.id !== filtro.barberoId || cita.servicio.id !== filtro.servicioId || cita.sede.id !== filtro.sedeId) {
        throw new ErrorApp("prohibido", 403, "Consulta no permitida.");
      }
    }
    if (p.fecha) return json({ huecos: await huecosDelDia(filtro, p.fecha) });
    return json({ dias: await diasDisponibles(filtro) });
  } catch (e) {
    return respuestaError(e);
  }
}
