import { exigirSesion } from "@/lib/server/sesion";
import { obtenerCatalogo } from "@/lib/server/catalogo";
import { json, respuestaError } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await exigirSesion();
    return json(await obtenerCatalogo());
  } catch (e) {
    return respuestaError(e);
  }
}
