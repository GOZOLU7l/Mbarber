import { canjearToken, borrarCookieSesion, fijarCookieSesion } from "@/lib/server/sesion";
import { huellaIp, json, leerJson, respuestaError, verificarOrigen } from "@/lib/server/http";
import { limitar } from "@/lib/server/limites";
import { estadoSesionActual } from "@/lib/server/estado-sesion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Canjea el token del fragmento de la URL por una cookie HttpOnly. No consume el enlace. */
export async function POST(req: Request) {
  try {
    verificarOrigen(req);
    await limitar(`sesion:${huellaIp(req)}`, 30, 600);
    const cuerpo = (await leerJson(req, 1024)) as { token?: unknown };
    const { sesionId, alcance } = await canjearToken(cuerpo?.token);
    await fijarCookieSesion(sesionId);
    return json({ ok: true, alcance });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function GET() {
  try {
    return json(await estadoSesionActual());
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    verificarOrigen(req);
    await borrarCookieSesion();
    return json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
